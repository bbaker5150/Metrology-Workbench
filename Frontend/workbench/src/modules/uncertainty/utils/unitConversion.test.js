import { describe, expect, it } from 'vitest';
import { getUniqueUnits, unitSystem } from './uncertaintyMath';
import { conversionUnitBase, convertMeasurementUnit, unitConverterCatalog } from './unitConversion';

describe('unit converter registry coverage', () => {
  it('exposes every canonical dropdown unit, all prefix families, ratio units and current session compounds', () => {
    const custom=['ft/s^2*(lb/lbf)', 'm^4/s', 'not-a-unit'];
    const catalog=unitConverterCatalog(custom), choices=catalog.flatMap(group=>group.options.map(option=>option.value));
    expect(choices).toEqual(expect.arrayContaining(getUniqueUnits(Object.keys(unitSystem.units))));
    expect(choices).toEqual(expect.arrayContaining(['%', 'ppm', 'ppb', 'dB', 'Units', 'm^4/s', 'ft/s^2*(lb/lbf)']));
    expect(choices).not.toContain('not-a-unit');
    expect(new Set(choices).size).toBe(choices.length);
    for(const unit of choices){expect(unitSystem.units[unit]).toBeDefined();expect(conversionUnitBase(unit)).toBeTruthy();}
    expect(unitConverterCatalog().flatMap(group=>group.options.map(option=>option.value))).not.toContain('m^4/s');
  });
  it('uses the same scales as the math engine for every registered prefix family', () => {
    for(const [unit,model] of Object.entries(unitSystem.units)) {
      const base=model.prefixBase || unit;
      const actual=convertMeasurementUnit(1,unit,base);
      const expected=unitSystem.fromBaseUnit(unitSystem.toBaseUnit(1,unit),base);
      expect(actual,unit).toBe(expected);
    }
  });
});

describe('absolute values versus uncertainty magnitudes', () => {
  it.each([
    [0,'degC','degF',32], [32,'degF','degC',0], [100,'degC','K',373.15],
    [273.15,'K','degF',32], [-40,'degF','degC',-40],
    [32,'degF dp','degC dp',0], [1000,'mdegC','degF',33.8],
    [32_000,'mdegF','degC',0], [1,'ydegF','degF',1e-24],
  ])('converts %s %s to %s', (value,from,to,result)=>{
    expect(convertMeasurementUnit(value,from,to)).toBeCloseTo(result,10);
  });
  it('keeps temperature differences and uncertainty conversion offset-free', () => {
    expect(convertMeasurementUnit(1.8,'degF','degC',{temperatureMode:'difference'})).toBeCloseTo(1,14);
    expect(unitSystem.toBaseUnit(1.8,'degF')).toBeCloseTo(1,14);
    expect(convertMeasurementUnit(1,'degC','K',{temperatureMode:'difference'})).toBe(1);
    expect(convertMeasurementUnit(1,'ft/s','m/s')).toBe(.3048);
    expect(convertMeasurementUnit(1,'km/h','m/s')).toBe(unitSystem.toBaseUnit(1,'km/h'));
  });
  it('converts session compounds with the shared dimensional scale', () => {
    expect(convertMeasurementUnit(1,'ft/s','m/s')).toBe(.3048);
    expect(convertMeasurementUnit(1,'ft^4/s','m^4/s')).toBeCloseTo(.3048**4,12);
    expect(convertMeasurementUnit(1000,'ppm','%')).toBe(.1);
    expect(convertMeasurementUnit(25,'%','Units')).toBe(.25);
  });
});

describe('logarithmic and contextual units', () => {
  it.each([[0,'dBm','mW',1],[30,'dBm','W',1],[-30,'dBm','W',1e-6],[1,'W','dBm',30],[30_000,'mdBm','W',1]])('converts %s %s to %s', (value,from,to,result)=>{
    expect(convertMeasurementUnit(value,from,to)).toBeCloseTo(result,12);
  });
  it('makes the power versus amplitude ratio explicit', () => {
    expect(convertMeasurementUnit(20,'dB','Units',{decibelMode:'power'})).toBe(100);
    expect(convertMeasurementUnit(20,'dB','Units',{decibelMode:'amplitude'})).toBe(10);
    expect(convertMeasurementUnit(10,'Units','dB',{decibelMode:'amplitude'})).toBe(20);
    expect(convertMeasurementUnit(100,'%','dB')).toBe(0);
  });
  it.each([
    [0,'W','dBm'], [-1,'Units','dB'], [1,'V','A'], [1,'unknown','V'],
    [1,'psig','psia'], [1,'degC*Units','K'], ['2oops','m','ft'], ['', 'm','ft'], [Infinity,'m','ft'], [100000,'dBm','W'], [1e308,'kV','mV'],
  ])('rejects non-convertible input %s %s -> %s', (value,from,to)=>{
    expect(()=>convertMeasurementUnit(value,from,to)).toThrow();
  });
});
