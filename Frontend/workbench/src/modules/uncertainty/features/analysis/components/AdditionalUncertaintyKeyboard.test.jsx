import React, { useState } from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, it, expect } from 'vitest';
import UncertaintyPanel, { InlineToleranceCell, applyToleranceCaseChange } from './UncertaintyPanel';
function Editor({kind, equation = '', openRequested = true}) {
  const [tolerance,setTolerance]=useState(kind==='parametric'?{}:{tmdeUncertaintyDefinition:{id:'d',kind,mode:'tolerance',columns:[{id:'c',name:'Uncertainty'}],rows:[{id:'r',point:0,values:{}}],variables:{},equation}});
  return <InlineToleranceCell tolerance={tolerance} activeRange={{id:'r',unit:'V'}} referencePoint={{value:1,unit:'V'}} biasRole="source" editable openRequested={openRequested} summaryOverride="Equation" onCommit={(type,value)=>setTolerance(current=>applyToleranceCaseChange(current,type,value))}/>;
}
describe('additional uncertainty keyboard collapse',()=>{
  it.each(['parametric','table','equation'])('commits the %s field with Enter while retaining its expanded editor', kind=>{
    const {container}=render(<Editor kind={kind}/>);
    const input=container.querySelector('.inline-tolerance-editor input');
    input.focus();
    fireEvent.change(input,{target:{value:'2'}});
    fireEvent.keyDown(input,{key:'Enter'});
    expect(container.querySelector('.inline-tolerance-editor')).toBeInTheDocument();
    expect(input).not.toHaveFocus();
    if(kind==='equation') expect(screen.getByRole('button',{name:'Edit uncertainty equation'}).querySelector('.katex')).not.toBeNull();
    else expect(input).toHaveValue('2');
  });
  it.each(['parametric','table','equation'])('collapses %s with Escape and can reopen the committed value', kind=>{
    const {container}=render(<Editor kind={kind}/>);
    const input=container.querySelector('.inline-tolerance-editor input');
    expect(input).not.toBeNull();
    input.focus();
    fireEvent.change(input,{target:{value:'2'}});
    fireEvent.keyDown(input,{key:'Escape'});
    expect(container.querySelector('.inline-tolerance-editor')).toBeNull();
    fireEvent.click(screen.getByTitle(/Set tolerance|Edit tolerance/));
    expect(container.querySelector('.inline-tolerance-editor')).not.toBeNull();
    if(kind==='equation') fireEvent.click(screen.getByRole('button',{name:'Edit uncertainty equation'}));
    expect(container.querySelector('.inline-tolerance-editor input').value).toBe('2');
  });
});

it('opens a saved additional uncertainty equation in KaTeX before the user chooses to edit',()=>{
  const {container}=render(<Editor kind="equation" equation="2/3" openRequested={false}/>);
  fireEvent.click(screen.getByText('Equation'));
  const preview=screen.getByRole('button',{name:'Edit uncertainty equation'});
  expect(preview.querySelector('.katex .mfrac')).not.toBeNull();
  expect(screen.queryByRole('textbox',{name:'Uncertainty equation'})).toBeNull();
  expect(container.querySelector('.inline-tolerance-editor input:focus')).toBeNull();
  fireEvent.click(preview);
  expect(screen.getByRole('textbox',{name:'Uncertainty equation'})).toHaveValue('2/3');
  expect(screen.getByRole('textbox',{name:'Uncertainty equation'})).toHaveFocus();
});

it('uses temperature symbols in the calculated and target summary',()=>{
  const point={id:'p',measurementType:'derived',equationString:'t',variableMappings:{t:'Temperature'},variableNominals:{t:{value:72,unit:'degF'}},components:[],testPointInfo:{parameter:{value:72,unit:'degF'}}};
  const {container}=render(<UncertaintyPanel testPointData={point} sessionData={{id:'s',uuts:[],tmdes:[],testPoints:[point]}} uutNominal={point.testPointInfo.parameter} calcResults={{calculatedNominalValue:72}} tmdeTolerancesData={[]}/>);
  expect(container.querySelector('.measurement-equation-status-main')).toHaveTextContent('°F');
  expect(container.querySelector('.measurement-equation-status-target')).toHaveTextContent('°F');
  expect(container.querySelector('.measurement-equation-status')).not.toHaveTextContent('degF');
});
