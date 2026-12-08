"""Check a Pilah receipt without the Pilah app.

Pilah's own check runs in the browser. This is a second, independent implementation of the same rules,
so nobody has to trust the app to know whether a receipt is genuine. It needs Python 3.9+ and the
`cryptography` package, and it never goes online.

Usage:
  python tools/verify_receipt.py "https://…/#/cek/<code>"     a receipt link, as shared on WhatsApp
  python tools/verify_receipt.py <code>                       the code alone
  python tools/verify_receipt.py --selftest                   check against tools/fixtures/receipts.json

What it checks, the same way the app does:
  1. The code unpacks (base64url, then raw deflate) into {v: 1, e: entry, k: public key}.
  2. The entry's SHA-256 hash is recomputed from its content (canonical JSON: sorted keys, no spaces).
  3. The signature on that hash verifies under the phone's public key (ECDSA P-256, SHA-256).
It prints the key's fingerprint, which should match the one on the unit's printed report.
The member and unit names in the receipt are for display only: they are not covered by the signature.
"""
import base64
import hashlib
import json
import sys
import zlib
from pathlib import Path

from cryptography.exceptions import InvalidSignature
from cryptography.hazmat.primitives import hashes
from cryptography.hazmat.primitives.asymmetric import ec
from cryptography.hazmat.primitives.asymmetric.utils import encode_dss_signature


def b64url_decode(s: str) -> bytes:
    return base64.urlsafe_b64decode(s + '=' * (-len(s) % 4))


def canonical(v) -> str:
    """Same output as canonical() in app/src/ledger/ledger.ts (JSON.stringify for scalars)."""
    if isinstance(v, dict):
        # JS sorts keys by UTF-16 code units; every key in a ledger entry is plain ASCII, where that equals sorted().
        return '{' + ','.join(f'{json.dumps(k, ensure_ascii=False)}:{canonical(v[k])}' for k in sorted(v)) + '}'
    if isinstance(v, list):
        return '[' + ','.join(canonical(x) for x in v) + ']'
    if isinstance(v, float) and v.is_integer():
        v = int(v)  # JSON.stringify(5.0) is "5"
    return json.dumps(v, ensure_ascii=False)


def entry_hash(e: dict) -> str:
    fields = {k: e[k] for k in ('id', 'unit_id', 'device_id', 'seq', 'ts', 'by', 'payload', 'prev_hash') if k in e}
    return hashlib.sha256(canonical(fields).encode('utf-8')).hexdigest()


def fingerprint(pub: bytes) -> str:
    h = hashlib.sha256(pub).hexdigest()[:8].upper()
    return f'{h[:4]}-{h[4:]}'


def check(code: str) -> dict:
    code = code.strip().split('#/cek/')[-1]
    try:
        p = json.loads(zlib.decompress(b64url_decode(code), -15))
        e, pub = p['e'], b64url_decode(p['k'])
        assert p.get('v') == 1
    except Exception as err:
        return {'ok': False, 'reason': f'not a Pilah receipt ({err.__class__.__name__})'}
    h = entry_hash(e)
    result = {'fingerprint': fingerprint(pub), 'hash': h, 'entry': e, 'names': {'member': p.get('n'), 'unit': p.get('u')}}
    if not e.get('sig'):
        return {**result, 'ok': False, 'reason': 'unsigned'}
    sig = b64url_decode(e['sig'])
    try:
        key = ec.EllipticCurvePublicKey.from_encoded_point(ec.SECP256R1(), pub)
        # WebCrypto signs as r || s (32 bytes each); cryptography wants DER.
        der = encode_dss_signature(int.from_bytes(sig[:32], 'big'), int.from_bytes(sig[32:], 'big'))
        key.verify(der, bytes.fromhex(h), ec.ECDSA(hashes.SHA256()))
    except (InvalidSignature, ValueError):
        return {**result, 'ok': False, 'reason': 'signature does not match this content and key'}
    return {**result, 'ok': True}


def describe(r: dict) -> str:
    if 'entry' not in r:
        return f"NOT VALID: {r['reason']}"
    e, pl = r['entry'], r['entry']['payload']
    lines = [f"{'GENUINE' if r['ok'] else 'NOT VALID: ' + r['reason']}",
             f"  receipt No. {e['seq']:06d} from phone {e['device_id']}, recorded {e['ts']} by {e['by']}",
             f"  signing key fingerprint {r['fingerprint']} (compare with the unit's printed report)"]
    if pl.get('type') == 'deposit':
        total = sum(round(l['grams'] * l['price_per_kg'] / 1000) for l in pl['lines'])
        for l in pl['lines']:
            lines.append(f"  {l['category']:<16} {l['grams'] / 1000:>7.2f} kg × Rp{l['price_per_kg']:,}/kg")
        for l in pl.get('rejected', []):
            lines.append(f"  turned away: {l['category']} {l['grams'] / 1000:.2f} kg ({l['reason']})")
        lines.append(f"  total Rp{total:,}")
    elif pl.get('type') == 'withdraw':
        lines.append(f"  payout Rp{pl['amount']:,}" + (f" ({pl['note']})" if pl.get('note') else ''))
    names = r['names']
    if names['member'] or names['unit']:
        lines.append(f"  shown as: {names['member'] or '?'} at {names['unit'] or '?'} (names are not signed)")
    return '\n'.join(lines)


if __name__ == '__main__':
    sys.stdout.reconfigure(encoding='utf-8')
    if sys.argv[1:] == ['--selftest']:
        fx = json.loads((Path(__file__).parent / 'fixtures' / 'receipts.json').read_text(encoding='utf-8'))
        bad = [name for name, want in fx['expect'].items() if check(fx[name])['ok'] != want]
        for name in fx['expect']:
            print(f'{name}: {describe(check(fx[name])).splitlines()[0]}')
        print('selftest', 'FAILED: ' + ', '.join(bad) if bad else 'passed')
        sys.exit(1 if bad else 0)
    if len(sys.argv) != 2:
        print(__doc__)
        sys.exit(2)
    r = check(sys.argv[1])
    print(describe(r))
    sys.exit(0 if r['ok'] else 1)
