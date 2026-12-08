import { describe, expect, it } from 'vitest'
import { kg, parseKg, rupiah, serial } from './format'
import { setLang } from '../i18n'

describe('format', () => {
  it('formats Indonesian money and weight', () => {
    setLang('id')
    expect(rupiah(12500)).toBe('Rp12.500')
    expect(kg(1250)).toBe('1,25 kg')
    expect(serial(42)).toBe('000042')
  })
  it('formats English money and weight', () => {
    setLang('en')
    expect(rupiah(12500)).toBe('Rp12,500')
    expect(kg(1250)).toBe('1.25 kg')
    setLang('id')
  })
  it('parses typed kilograms with comma or dot, rejects junk', () => {
    expect(parseKg('1,25')).toBe(1250)
    expect(parseKg('0.5')).toBe(500)
    expect(parseKg('')).toBe(0)
    expect(parseKg('1,2345')).toBeNull()
    expect(parseKg('abc')).toBeNull()
  })
})
