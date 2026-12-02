import { describe, it, expect } from "vitest";
import { createDynamicDefinition, createDynamicComponent, resolveDynamicComponent, resolveDynamicComponents, updateDynamicDefinition, availableDynamicDefinitions, attachDynamicComponent, removeDynamicDefinitionFromPicker, removeDynamicBudgetComponent, parseDynamicTablePoint, convertDynamicTablePoint, dynamicTablePointErrors } from "./dynamicBudgetComponents";
import { computeUncertaintyForPoint, computePointRiskMetrics, updateSharedDynamicDefinition } from "./riskCompute";

const table = () => { const d = createDynamicDefinition("table", {unit:"V"}); const id=d.columns[0].id;
  return {...d,mode:"standard",distribution:"1",name:"Head correction",rows:[{id:"a",point:"100",values:{[id]:{value:"0.012"}}},{id:"b",point:"200",values:{[id]:{value:"0.023"}}}]}; };
const point = (value, component) => ({id:String(value),measurementType:"direct",testPointInfo:{parameter:{name:"Voltage",value,unit:"V"}},components:[component],tmdeTolerances:[],uutTolerance:{floor:{high:1,low:-1,unit:"V",symmetric:true,distribution:"1.732"}}});

describe('inclusive tabular uncertainty ranges', () => {
  const mixed = () => {
    const definition = table(), column = definition.columns[0].id;
    return { ...definition, rows: [['10 to 13', .2], [14, .3], [15, .4]].map(([value, uncertainty], index) =>
      ({ id: String(index), point: value, values: { [column]: { value: uncertainty } } })) };
  };
  const result = (definition, value, unit = 'V') => resolveDynamicComponent(createDynamicComponent(definition), definition, { value, unit });

  it.each([[10, .2], [11.5, .2], [13, .2], [14, .3], [15, .4]])('matches %s in mixed range/exact rows', (value, expected) => {
    expect(result(mixed(), value)).toMatchObject({ value_native: expected, pendingReason: null });
  });
  it.each([9.999, 13.001, 13.5, 14.5, 15.001])('does not interpolate or extrapolate a gap at %s', value => {
    expect(result(mixed(), value).pendingReason).toMatch(/No table entry/);
  });
  it('matches signed/scientific ranges and tiny values without widening their bounds', () => {
    const definition = mixed(); definition.rows = [definition.rows[0]];
    definition.rows[0].point = '-5e-3 to +2.5E-3';
    for (const value of [-.005, -.001, 0, .0025]) expect(result(definition, value).value_native).toBe(.2);
    expect(result(definition, .00250001).pendingReason).toMatch(/No table entry/);
    definition.rows[0].point = '-2e-12 to -1e-12';
    expect(result(definition, -1.5e-12).value_native).toBe(.2);
    expect(result(definition, 0).pendingReason).toMatch(/No table entry/);
    expect(parseDynamicTablePoint('−3 to −1')).toMatchObject({ kind: 'range', min: -3, max: -1 });
    expect(parseDynamicTablePoint('1 to 1')).toMatchObject({ kind: 'range', min: 1, max: 1 });
  });
  it('converts both interval bounds, including absolute temperature offsets, without changing uncertainty units', () => {
    const definition = mixed();
    expect(result(definition, 12500, 'mV').value_native).toBe(.2);
    expect(convertDynamicTablePoint('10 to 13', 'V', 'mV')).toBe('10000 to 13000');
    expect(convertDynamicTablePoint('10000 to 13000', 'mV', 'V')).toBe('10 to 13');
    expect(convertDynamicTablePoint('32 to 212', 'degF', 'degC')).toBe('0 to 100');
    expect(convertDynamicTablePoint('0 to 100', 'degC', 'K')).toBe('273.15 to 373.15');
    definition.measurementUnit = definition.outputUnit = 'degC';
    definition.rows[0].point = '0 to 100'; definition.rows = [definition.rows[0]];
    expect(result(definition, 32, 'degF').value_native).toBe(.2);
    expect(result(definition, 212, 'degF').value_native).toBe(.2);
    expect(result(definition, 500, 'degF').pendingReason).toMatch(/No table entry/);
  });
  it('converts prefixed absolute temperatures and dBm coordinates through the shared converter', () => {
    expect(convertDynamicTablePoint('0 to 1000', 'mdegC', 'degF', true)).toBe('32 to 33.8');
    expect(convertDynamicTablePoint('0 to 30', 'dBm', 'W', true)).toBe('0.001 to 1');
    const definition=mixed(); definition.measurementUnit=definition.outputUnit='W';
    definition.rows=[{...definition.rows[0],point:'0.001 to 1'}];
    expect(result(definition,0,'dBm').value_native).toBe(.2);
    expect(result(definition,30,'dBm').value_native).toBe(.2);
  });
  it.each(['100 to 50', '50 to', 'to 100', 'one to two', '1e309 to 2e309', '50 to 100 to 150'])('reports invalid interval %s without a calculated uncertainty', value => {
    const definition = mixed(); definition.rows = [{ ...definition.rows[0], point: value }];
    expect(parseDynamicTablePoint(value).kind).toBe('invalid');
    expect(dynamicTablePointErrors(definition.rows)[0]).toBeTruthy();
    expect(result(definition, 75)).toMatchObject({ value_native: null });
    expect(result(definition, 75).pendingReason).toMatch(/Row 1/);
  });
  it.each([['10 to 13', '13 to 15', 13], ['10 to 13', 12, 12], ['10 to 20', '12 to 14', 13]])
  ('rejects ambiguity between %s and %s, including their shared boundary', (left, right, nominal) => {
    const definition = mixed(); definition.rows = [{ ...definition.rows[0], point: left }, { ...definition.rows[1], point: right }];
    expect(result(definition, nominal).pendingReason).toMatch(/Overlapping/);
    expect(result(definition, nominal).value_native).toBeNull();
    expect(dynamicTablePointErrors(definition.rows).every(Boolean)).toBe(true);
  });
  it('flags every nested overlap, ignores blank rows, and keeps disjoint exact behavior', () => {
    const rows = ['0 to 100', '10 to 20', 30, '', '200'].map(point => ({ point }));
    expect(dynamicTablePointErrors(rows).map(Boolean)).toEqual([true, true, true, false, false]);
    expect(parseDynamicTablePoint('  ')).toEqual({ kind: 'empty' });
    const definition = mixed(); definition.rows.push({ id: 'empty', point: '', values: {} });
    expect(result(definition, 14).value_native).toBe(.3);
  });
  it('reuses an existing interval without appending a competing exact row and survives serialization', () => {
    const definition = mixed(), p = { ...point(12), components: [] };
    const attached = attachDynamicComponent({ testPoints: [p], dynamicBudgetDefinitions: [definition] }, p.id, 'table', null, definition);
    expect(attached.openEditor).toBe(false);
    expect(attached.session.dynamicBudgetDefinitions[0].rows).toHaveLength(3);
    const restored = JSON.parse(JSON.stringify(attached.session));
    expect(resolveDynamicComponents(restored.testPoints[0].components, restored.testPoints[0], restored)[0].value_native).toBe(.2);
    expect(computeUncertaintyForPoint(restored.testPoints[0], restored).combined_uncertainty_absolute_base).toBeCloseTo(.2);
    const outside = { ...p, testPointInfo: { parameter: { value: 16, unit: 'V' } } };
    const added = attachDynamicComponent({ ...attached.session, testPoints: [outside] }, p.id, 'table', null, definition);
    expect(added.session.dynamicBudgetDefinitions[0].rows.at(-1).point).toBe(16);
  });
  it('applies asymmetric limits and independent output columns over a range', () => {
    const definition = mixed(); definition.mode = 'limits'; definition.distribution = '2';
    definition.columns.push({ id: 'other', name: 'Other' });
    definition.rows[0].values.other = { low: -.4, high: .8 };
    const resolved = resolveDynamicComponent(createDynamicComponent(definition, 'other'), definition, { value: 12, unit: 'V' });
    expect(resolved.value_native).toBeCloseTo(.3);
    expect(resolved.dynamicSummary).toBe('-0.4 to 0.8 V');
  });
});

it.each(['table', 'equation'])('removes a shared %s choice without changing existing budgets or resurrecting it on reload', kind => {
  const definition = kind === 'table' ? table() : { ...createDynamicDefinition('equation', { unit: 'V' }), mode: 'standard', equation: 'x/1000', pointVariable: 'x' };
  const component = createDynamicComponent(definition);
  // Legacy imports may carry the definition only in linked point snapshots.
  const session = { testPoints: [point(100, component), point(200, { ...component, id: 'second' })] };
  const before = session.testPoints.map(p => resolveDynamicComponents(p.components, p, session)[0].value_native);
  const removed = removeDynamicDefinitionFromPicker(session, definition.id);
  const reloaded = JSON.parse(JSON.stringify(removed));
  expect(availableDynamicDefinitions(reloaded)).toEqual([]);
  expect(reloaded.testPoints.map(p => p.components.length)).toEqual([1, 1]);
  expect(reloaded.testPoints.map(p => resolveDynamicComponents(p.components, p, reloaded)[0].value_native)).toEqual(before);
  const edited = updateDynamicDefinition(reloaded, { ...reloaded.dynamicBudgetDefinitions[0], name: 'Renamed in existing budget' });
  expect(availableDynamicDefinitions(edited)).toEqual([]);
  expect(availableDynamicDefinitions(session)).toHaveLength(1);
});

it('deletes unused library definitions and does not reuse removed unfinished components', () => {
  const p = { ...point(100), components: [] };
  const session = attachDynamicComponent({ testPoints: [p] }, p.id, 'table').session;
  const definition = session.dynamicBudgetDefinitions[0];
  const removed = removeDynamicDefinitionFromPicker(session, definition.id);
  const created = attachDynamicComponent(removed, p.id, 'table');
  expect(created.component.dynamicDefinitionId).not.toBe(definition.id);
  expect(created.component.dynamicDefinition.name).toBe('Tabular component 2');
  const unused = { ...session, testPoints: [p] };
  expect(removeDynamicDefinitionFromPicker(unused, definition.id).dynamicBudgetDefinitions).toEqual([]);
});
it("keeps a reused complete table collapsed but opens missing or unfinished entries", () => {
  const definition = table();
  const p = { ...point(100), components: [] };
  const session = { testPoints: [p], dynamicBudgetDefinitions: [definition] };
  expect(attachDynamicComponent(session, p.id, 'table', null, definition).openEditor).toBe(false);
  const missing = { ...p, testPointInfo: { parameter: { value: 300, unit: 'V' } } };
  expect(attachDynamicComponent({ ...session, testPoints: [missing] }, p.id, 'table', null, definition).openEditor).toBe(true);
  const input = { ...p, measurementType: 'derived', variableMappings: { v: 'Voltage' }, variableNominals: { v: { value: 200000, unit: 'mV' } } };
  expect(attachDynamicComponent({ ...session, testPoints: [input] }, p.id, 'table', { kind: 'input', variableType: 'Voltage' }, definition).openEditor).toBe(false);
  const unfinished = { ...definition, mode: 'tolerance', distribution: '' };
  expect(attachDynamicComponent({ ...session, dynamicBudgetDefinitions: [unfinished] }, p.id, 'table', null, unfinished).openEditor).toBe(true);
  expect(attachDynamicComponent({ testPoints: [p] }, p.id, 'table').openEditor).toBe(true);
});
it("new error-limit components wait for an explicit distribution", () => {
  const d = createDynamicDefinition("table", { unit: "V" });
  d.rows[0] = { ...d.rows[0], point: 25, values: { [d.columns[0].id]: { value: .2 } } };
  const c = createDynamicComponent(d);
  expect(resolveDynamicComponent(c, d, { value: 25, unit: "V" }).pendingReason).toMatch(/distribution/);
  expect(resolveDynamicComponent(c, { ...d, distribution: "2" }, { value: 25, unit: "V" }).value_native).toBe(.1);
  expect(resolveDynamicComponent(c, { ...d, measurementUnit: "", outputUnit: "", distribution: "2" }, { value: 25, unit: "V" })).toMatchObject({ value_native: .1, unit_native: "V" });
});
it("evaluates asymmetric equations with shared variables and validates their order", () => {
  const d = { ...createDynamicDefinition("equation", { unit: "V" }), mode: "limits", distribution: "2", lowerEquation: "-x*a", upperEquation: "x*b", pointVariable: "x", variables: { a: { value: .01 }, b: { value: .02 } } };
  const c = createDynamicComponent(d);
  expect(resolveDynamicComponent(c, d, { value: 100, unit: "V" })).toMatchObject({ value_native: .75, dynamicSummary: "-1 to 2 V" });
  expect(resolveDynamicComponent(c, { ...d, lowerEquation: "3" }, { value: 100, unit: "V" }).pendingReason).toMatch(/upper/);
  expect(resolveDynamicComponent(c, { ...d, outputUnit: "A" }, { value: 100, unit: "V" }).pendingReason).toMatch(/incompatible/);
});
describe("shared dynamic budget definitions",()=>{
  it("looks up copied and newly created points without carrying the source's result",()=>{
    const d=table(), c=createDynamicComponent(d); const session={dynamicBudgetDefinitions:[d],uncReq:{uncertaintyConfidence:95}};
    for(const [nominal,expected] of [[100,.012],[200,.023]]) {
      const p=point(nominal,JSON.parse(JSON.stringify(c)));
      expect(resolveDynamicComponents(p.components,p,session)[0].value_native).toBe(expected);
      expect(computeUncertaintyForPoint(p,session).combined_uncertainty_absolute_base).toBeCloseTo(expected,10);
    }
  });
  it("updates all references and fresh risk metrics when one shared definition changes",()=>{
    const d=table(), c=createDynamicComponent(d), p=point(100,c), p2=point(200,c);
    const session={dynamicBudgetDefinitions:[d],testPoints:[p,p2],uncReq:{uncertaintyConfidence:95,reliability:95,reqPFA:2,calInt:12,neededTUR:4,measRelCalcAssumed:85,guardBandMultiplier:1}};
    const before=computePointRiskMetrics(p,session);
    const changed={...d,rows:d.rows.map(row=>({...row,values:{[d.columns[0].id]:{value:"0.25"}}}))};
    const next=updateDynamicDefinition(session,changed);
    expect(next.testPoints.every(p=>p.components[0].dynamicDefinition===changed)).toBe(true);
    expect(resolveDynamicComponents(p2.components,p2,next)[0].value_native).toBe(.25);
    expect(computePointRiskMetrics(p,next)).not.toEqual(before);
    expect(session.dynamicBudgetDefinitions[0]).toBe(d);
  });
  it("does not interpolate, extrapolate, accept duplicate points, or use stale risk",()=>{
    const d=table(),c=createDynamicComponent(d),session={dynamicBudgetDefinitions:[d],uncReq:{uncertaintyConfidence:95}};
    expect(resolveDynamicComponent(c,d,{value:150,unit:"V"}).pendingReason).toMatch(/No table entry/);
    expect(computePointRiskMetrics({...point(150,c),expanded_uncertainty_absolute_base:1},session)).toBeNull();
    expect(resolveDynamicComponent(c,{...d,rows:[d.rows[0],d.rows[0]]},{value:100,unit:"V"}).pendingReason).toMatch(/Duplicate/);
  });
  it("matches equivalent units and keeps separate uncertainty columns",()=>{
    const d=table();d.columns.push({id:"other",name:"Other"});d.rows[0].values.other={value:"2"};
    const result=resolveDynamicComponent(createDynamicComponent(d,"other"),d,{value:100000,unit:"mV"});
    expect(result.value_native).toBe(2);
    expect(result.name).toBe("Head correction — Other");
    expect(resolveDynamicComponent(createDynamicComponent(d),d,{value:100,unit:"A"}).pendingReason).toMatch(/incompatible/);
  });
  it("uses half the error-limit span and the selected distribution",()=>{
    const d=table();d.mode="limits";d.distribution="2";d.rows[0].values[d.columns[0].id]={low:"-.14",high:".13"};
    expect(resolveDynamicComponent(createDynamicComponent(d),d,{value:100,unit:"V"}).value_native).toBeCloseTo(.0675);
  });
  it("evaluates the measurement variable independently on each point",()=>{
    const d={...createDynamicDefinition("equation",{unit:"V"}),mode:"standard",distribution:"1",equation:"A*B+C",pointVariable:"A",variables:{A:{name:"Point",value:""},B:{name:"Scale",value:"10"},C:{name:"Offset",value:"2.2"}}};
    const c=createDynamicComponent(d);
    expect(resolveDynamicComponent(c,d,{value:100,unit:"V"}).value_native).toBe(1002.2);
    expect(resolveDynamicComponent(c,d,{value:200,unit:"V"}).value_native).toBe(2002.2);
    expect(resolveDynamicComponent(c,d,{value:0,unit:"V"}).value_native).toBe(2.2);
    expect(resolveDynamicComponent(c,{...d,equation:"import('x')"},{value:100,unit:"V"}).pendingReason).toBeTruthy();
    expect(resolveDynamicComponent(c,{...d,equation:"1/0"},{value:100,unit:"V"}).pendingReason).toMatch(/finite/);
    expect(resolveDynamicComponent(c,{...d,equation:"-1"},{value:100,unit:"V"}).pendingReason).toMatch(/negative/);
  });
  it("retains portable definitions through session and budget serialization",()=>{
    const d=table(), c=createDynamicComponent(d);
    const session=JSON.parse(JSON.stringify({testPoints:[point(100,c)]}));
    expect(availableDynamicDefinitions(session)).toEqual([d]);
    expect(resolveDynamicComponents([c],point(200,c),session)[0].value_native).toBe(.023);
  });
});

it("matches temperature nominals with offsets and does not merge tiny distinct points",()=>{
  const d=table();d.measurementUnit='degC';d.outputUnit='degC';d.rows[0].point=0;
  const c=createDynamicComponent(d);
  expect(resolveDynamicComponent(c,d,{value:32,unit:'degF'}).value_native).toBe(.012);
  d.measurementUnit='V';d.outputUnit='V';
  expect(resolveDynamicComponent(c,d,{value:1e-12,unit:'V'}).pendingReason).toMatch(/No table entry/);
});
it("resolves shared dynamic components in derived input budgets",()=>{
  const d=table(), c=createDynamicComponent(d,null,{kind:'input',variableType:'Input'});
  const p={...point(200,c),measurementType:'derived',equationString:'X*2',variableMappings:{X:'Input'},variableNominals:{X:{value:100,unit:'V'}}};
  const session={dynamicBudgetDefinitions:[d],uncReq:{uncertaintyConfidence:95}};
  expect(resolveDynamicComponents(p.components,p,session)[0].value_native).toBe(.012);
  expect(computeUncertaintyForPoint(p,session).combined_uncertainty_absolute_base).toBeCloseTo(.024);
});

it("refreshes cached uncertainty for unopened points on a shared edit",()=>{
  const d=table(),c=createDynamicComponent(d),p=point(100,c),p2=point(200,c);
  const session={testPoints:[p,p2],dynamicBudgetDefinitions:[d],uncReq:{uncertaintyConfidence:95}};
  const changed={...d,rows:d.rows.map(row=>({...row,values:{[d.columns[0].id]:{value:.5}}}))};
  const next=updateSharedDynamicDefinition(session,changed);
  expect(next.testPoints.map(p=>p.combined_uncertainty_absolute_base)).toEqual([.5,.5]);
});


it.each([["degF", "°F"], ["degC", "°C"], ["Ohm", "Ω"], ["um", "µm"]])("formats dynamic budget limits with display symbols for %s", (unit, label) => {
  for (const kind of ['table', 'equation']) {
    const d = { ...createDynamicDefinition(kind, { value: 1, unit }), mode: 'standard', equation: 'x*2', pointVariable: 'x' };
    d.rows[0] = { ...d.rows[0], point: 1, values: { [d.columns[0].id]: { value: 2 } } };
    const resolved = resolveDynamicComponent(createDynamicComponent(d), d, { value: 1, unit });
    expect(resolved.dynamicSummary).toBe(`± 2 ${label}`);
    expect(resolved.unit_native).toBe(unit);
  }
});


it("binds shared input budgets to their own live nominal and final budgets to the point", () => {
  const points = [2,3].map((w,i) => ({ id: String(i), measurementType: 'derived', equationString: 'w*l', variableMappings: { w: 'Weight', l: 'Length' }, variableNominals: { w: { value:w,unit:'ozf' }, l:{value:2,unit:'in'} }, testPointInfo:{parameter:{value:w*2,unit:'in-ozf'}}, components: [] }));
  let session = attachDynamicComponent({testPoints:points},'0','equation',{kind:'input',variableType:'Weight'}).session;
  const definition = {...session.dynamicBudgetDefinitions[0],equation:'x/10',pointVariable:'x',mode:'standard'};
  session = updateDynamicDefinition(session,definition);
  session = attachDynamicComponent(session,'1','equation',{kind:'input',variableType:'Weight'},definition).session;
  expect(definition.measurementUnit).toBe('ozf');
  expect(session.testPoints.map(p=>resolveDynamicComponents(p.components,p,session)[0].value_native)).toEqual([.2,.3]);
  session.testPoints[1].variableNominals.w.value=5;
  expect(resolveDynamicComponents(session.testPoints[1].components,session.testPoints[1],session)[0].value_native).toBe(.5);
  const noUnit={...session.testPoints[0],variableNominals:{w:{value:2,unit:''}}};
  expect(resolveDynamicComponents(noUnit.components,noUnit,session)[0]).toMatchObject({pendingReason:null,unit_native:'ozf',value_native:.2});
  const final=attachDynamicComponent(session,'1','equation').session;
  expect(final.dynamicBudgetDefinitions.at(-1).measurementUnit).toBe('in-ozf');
});

it.each(['table', 'equation'])("reuses one named %s draft across points and avoids duplicate budget rows", kind => {
  const p1 = point(100, null), p2 = point(200, null);
  p1.components = []; p2.components = [];
  let session = { testPoints: [p1, p2] };
  session = attachDynamicComponent(session, p1.id, kind).session;
  session = attachDynamicComponent(session, p1.id, kind).session;
  session = attachDynamicComponent(session, p2.id, kind).session;
  expect(session.dynamicBudgetDefinitions).toHaveLength(1);
  expect(session.dynamicBudgetDefinitions[0].name).toBe(`${kind === 'table' ? 'Tabular' : 'Equation'} component 1`);
  expect(session.testPoints.map(p => p.components.length)).toEqual([1, 1]);
  expect(session.testPoints[0].components[0].dynamicDefinitionId).toBe(session.testPoints[1].components[0].dynamicDefinitionId);
  if (kind === 'table') expect(session.dynamicBudgetDefinitions[0].rows.map(row => row.point)).toEqual([100, 200]);
});

it("repairs a legacy equation bound to the final point's different physical quantity", () => {
  const definition = { ...createDynamicDefinition('equation', {unit:'ozf'}, {unit:'in-ozf'}), equation:'x/10', pointVariable:'x', mode:'standard' };
  expect(resolveDynamicComponent(createDynamicComponent(definition), definition, {value:3,unit:'ozf'}).value_native).toBe(.3);
});

it.each(['table','equation'])("keeps a unitless %s draft reusable and evaluates its authored uncertainty", kind => {
  const p = {id:'p',components:[],measurementType:'derived',variableMappings:{w:'Weight'},variableNominals:{w:{value:2,unit:''}}};
  let session = attachDynamicComponent({testPoints:[p]}, 'p', kind, {kind:'input',variableType:'Weight'}).session;
  session = attachDynamicComponent(session, 'p', kind, {kind:'input',variableType:'Weight'}).session;
  expect(session.dynamicBudgetDefinitions).toHaveLength(1);
  expect(session.testPoints[0].components).toHaveLength(1);
  const definition=session.dynamicBudgetDefinitions[0];
  session=updateDynamicDefinition(session,{...definition,mode:'standard',equation:'x/10',pointVariable:'x',
    rows:[{...definition.rows[0],point:2,values:{[definition.columns[0].id]:{value:.2}}}]});
  const result=resolveDynamicComponents(session.testPoints[0].components,p,session)[0];
  expect(result).toMatchObject({pendingReason:null,unit_native:'',value_native:.2,value:.2});
});

it("reuses an authored table at a new point and shares later edits without altering other rows", () => {
  const p1 = point(100, null), p2 = point(200, null); p1.components = []; p2.components = [];
  let session = attachDynamicComponent({ testPoints: [p1, p2] }, p1.id, 'table').session;
  const definition = session.dynamicBudgetDefinitions[0], column = definition.columns[0].id;
  session = updateDynamicDefinition(session, { ...definition, mode: 'standard', rows: [{ ...definition.rows[0], values: { [column]: { value: .1 } } }] });
  session = attachDynamicComponent(session, p2.id, 'table', null, session.dynamicBudgetDefinitions[0]).session;
  session = attachDynamicComponent(session, p2.id, 'table', null, definition).session;
  expect(session.dynamicBudgetDefinitions).toHaveLength(1);
  expect(session.testPoints[1].components).toHaveLength(1);
  const updated = { ...session.dynamicBudgetDefinitions[0], rows: session.dynamicBudgetDefinitions[0].rows.map(row => ({ ...row, values: { [column]: { value: row.point / 1000 } } })) };
  session = updateDynamicDefinition(session, updated);
  expect(session.testPoints.map(p => resolveDynamicComponents(p.components, p, session)[0].value_native)).toEqual([.1, .2]);
  const distinct = attachDynamicComponent(session, p1.id, 'table').session;
  expect(distinct.dynamicBudgetDefinitions).toHaveLength(2);
  expect(distinct.dynamicBudgetDefinitions[1].name).toBe('Tabular component 2');
});


it.each(["table", "equation"])("isolates %s instances for blank input names", kind => {
 const point = { id: "p", measurementType: "derived", variableMappings: { a: "", b: "", c: "", d: "" }, variableNominals: {}, components: [] };
 const first = attachDynamicComponent({ testPoints: [point] }, "p", kind, { kind: "input", variableSymbol: "a", variableType: "" });
 const second = attachDynamicComponent(first.session, "p", kind, { kind: "input", variableSymbol: "b", variableType: "" });
 expect(first.component.id).not.toBe(second.component.id);
 expect(second.session.testPoints[0].components.map(c => c.variableSymbol)).toEqual(["a", "b"]);
 const final = attachDynamicComponent(second.session, "p", kind, { kind: "final" });
 expect(final.session.testPoints[0].components).toHaveLength(3);
});

it("removes unused definitions from the picker only after their last budget instance is deleted", () => {
  const def = table();
  const component = createDynamicComponent(def);
  const session = { dynamicBudgetDefinitions: [def], testPoints: [point(100, component), point(200, { ...component, id: "second" })] };
  const first = removeDynamicBudgetComponent(session, "100", component.id);
  expect(availableDynamicDefinitions(first)).toHaveLength(1);
  expect(resolveDynamicComponents(first.testPoints[1].components, first.testPoints[1], first)[0].value_native).toBe(.023);
  const last = removeDynamicBudgetComponent(first, "200", "second");
  expect(availableDynamicDefinitions(JSON.parse(JSON.stringify(last)))).toEqual([]);
  expect(session.testPoints[0].components).toHaveLength(1);
});
