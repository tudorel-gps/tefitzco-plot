import { describe, expect, it } from 'vitest';
import {
  degreeStep,
  engExponent,
  formatSI,
  linearAxisFormat,
  linearMinorTicks,
  linearTicks,
  logMinorTicks,
  logTickLabel,
  logTicks,
  niceStep,
  parseSI, formatValue } from '../src/plot/ticks';

const EN = { decimal: '.' };
const RO = { decimal: ',' };

describe('ticks', () => {
  it('nice steps are 1, 2 or 5 × 10^k', () => {
    expect(niceStep(5e-3, 6)).toBeCloseTo(1e-3, 15); // 5 ms / 6 = 0.83 ms → 1 ms
    expect(niceStep(10, 6)).toBe(2); // 1.67 → 2
    expect(niceStep(3.3, 6)).toBe(0.5); // 0.55 → 0.5
    expect(niceStep(0)).toBe(1);
  });

  it('linear ticks lie inside the range, without float noise', () => {
    expect(linearTicks(0, 5e-3).major).toEqual([0, 0.001, 0.002, 0.003, 0.004, 0.005]);
    expect(linearTicks(-0.25, 1.05).major).toEqual([-0.2, 0, 0.2, 0.4, 0.6, 0.8, 1]);
    expect(linearTicks(0.1, 0.7, 6).major).toEqual([0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7]);
  });

  it('log ticks are the decades inside the range', () => {
    expect(logTicks(1, 1e5).major).toEqual([1, 10, 100, 1000, 1e4, 1e5]);
    expect(logTicks(3, 2000).major).toEqual([10, 100, 1000]);
  });
});

describe('SI formatting', () => {
  it('engineering exponents', () => {
    expect(engExponent(4.97)).toBe(0);
    expect(engExponent(1e-3)).toBe(-3);
    expect(engExponent(999e-6)).toBe(-6);
    expect(engExponent(159.15)).toBe(0);
    expect(engExponent(1e5)).toBe(3);
    expect(engExponent(0)).toBe(0);
  });

  it('a linear axis gets one prefix, shown with the unit', () => {
    // 0..5 ms in 1 ms steps → "ms" and plain integers.
    expect(linearAxisFormat(linearTicks(0, 5e-3), 's', EN)).toEqual({ unitText: 'ms', labels: ['0', '1', '2', '3', '4', '5'] });
    // 0..3.4 mA in 0.5 mA steps → one decimal.
    const t = linearTicks(0, 3.4e-3);
    expect(linearAxisFormat(t, 'A', RO).labels.slice(0, 3)).toEqual(['0,0', '0,5', '1,0']);
    expect(linearAxisFormat(t, 'A', RO).unitText).toBe('mA');
    // dB never takes a prefix; negative numbers use a real minus sign.
    expect(linearAxisFormat(linearTicks(-60, 0), 'dB', EN)).toEqual({
      unitText: 'dB',
      labels: ['−60', '−50', '−40', '−30', '−20', '−10', '0'],
    });
  });

  it('single values with their own prefix', () => {
    // 5·(1 − e^−1) = 3.160603 V
    expect(formatSI(3.160603, 'V', EN)).toBe('3.161 V');
    expect(formatSI(3.160603e-3, 'A', RO)).toBe('3,161 mA');
    expect(formatSI(159.1549, 'Hz', EN)).toBe('159.2 Hz');
    expect(formatSI(-3.0103, 'dB', EN)).toBe('−3.010 dB');
    expect(formatSI(0.99996, 'V', EN)).toBe('1.000 V');
    expect(formatSI(999.96e-3, 'V', EN)).toBe('1.000 V'); // would round to 1000 mV
    expect(formatSI(0, 'V', EN)).toBe('0.000 V');
    expect(formatSI(1e-3, '', EN)).toBe('0.001000');
  });

  it('log tick labels', () => {
    expect([1, 10, 100, 1e3, 1e4, 1e5, 1e6].map((v) => logTickLabel(v, EN))).toEqual(['1', '10', '100', '1k', '10k', '100k', '1M']);
  });
});

describe('degree axes', () => {
  it('steps of 15/30/45/90° for phase', () => {
    expect(degreeStep(90)).toBe(15); // 0..−90: 90/6 = 15
    expect(degreeStep(180)).toBe(30);
    expect(degreeStep(270)).toBe(45);
    expect(degreeStep(540)).toBe(90);
    expect(degreeStep(20)).toBe(2); // small spans: normal nice steps (20/6 = 3.3 → 2)
    expect(linearTicks(-94.5, 4.5, 6, degreeStep(99)).major).toEqual([-90, -75, -60, -45, -30, -15, 0]);
  });
});

describe('minor ticks and log axes', () => {
  it('linear minor ticks split each step in 5, 4 (for 2×) or 3 (degrees)', () => {
    expect(linearMinorTicks(0, 2, 1)).toEqual([0.2, 0.4, 0.6, 0.8, 1.2, 1.4, 1.6, 1.8]);
    expect(linearMinorTicks(0, 4, 2)).toEqual([0.5, 1, 1.5, 2.5, 3, 3.5]);
    expect(linearMinorTicks(-90, 0, 45, true)).toEqual([-75, -60, -30, -15]);
    expect(linearMinorTicks(0, 1e-3, 5e-4)).toEqual([1e-4, 2e-4, 3e-4, 4e-4, 6e-4, 7e-4, 8e-4, 9e-4]);
  });

  it('log ticks: decades, else 1-2-5, else every 1..9', () => {
    expect(logTicks(1e-3, 10).major).toEqual([0.001, 0.01, 0.1, 1, 10]);
    expect(logTicks(3, 40).major).toEqual([5, 10, 20]);
    // I(R1) of the RC charge from 0.5 to 4 ms, padded: 1.7 decades → 1-2-5.
    expect(logTicks(76.93e-6, 3.611e-3).major).toEqual([1e-4, 2e-4, 5e-4, 1e-3, 2e-3]);
    expect(logTicks(2.5, 4.5).major).toEqual([3, 4]);
    expect(logMinorTicks(1, 100, [1, 10, 100])).toEqual([2, 3, 4, 5, 6, 7, 8, 9, 20, 30, 40, 50, 60, 70, 80, 90]);
  });
});

describe('reading typed numbers', () => {
  it('SI prefixes, units, decimal comma, minus sign', () => {
    expect(parseSI('2m')).toBeCloseTo(2e-3, 15);
    expect(parseSI('2 ms')).toBeCloseTo(2e-3, 15);
    expect(parseSI('1.5k')).toBe(1500);
    expect(parseSI('4,7µ')).toBeCloseTo(4.7e-6, 18);
    expect(parseSI('4.7u')).toBeCloseTo(4.7e-6, 18);
    expect(parseSI('100 Hz')).toBe(100);
    expect(parseSI('3 MHz')).toBe(3e6);
    expect(parseSI('−3 dB')).toBe(-3);
    expect(parseSI('1e-3')).toBe(1e-3);
    expect(parseSI('-45°')).toBe(-45);
    expect(parseSI('.5')).toBe(0.5);
    expect(parseSI('')).toBeNaN();
    expect(parseSI('abc')).toBeNaN();
    expect(parseSI('1 2')).toBeNaN();
  });
});

describe('formatValue (tables)', () => {
  const en = { decimal: '.' };
  it('dB and degrees: two decimals, no −0.00', () => {
    expect(formatValue(-0.0001714, 'dB', en)).toBe('0.00 dB');
    expect(formatValue(-3.0103, 'dB', en)).toBe('−3.01 dB');
    expect(formatValue(3.486, '°', { decimal: ',' })).toBe('3,49°');
  });
  it('other units: SI prefixes as before', () => {
    expect(formatValue(0.0031606, 'V', en)).toBe('3.161 mV');
  });
});
