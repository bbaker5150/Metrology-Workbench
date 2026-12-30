import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import UnitConverter from './UnitConverter';
import { SessionUnitsProvider } from '../../context/SessionUnitsContext';

const category = label => {
  fireEvent.click(screen.getByRole('button',{name:'Conversion category'}));
  fireEvent.click(screen.getByRole('option',{name:label,exact:true}));
};
const unit = (side, label) => {
  fireEvent.click(screen.getByRole('button',{name:`${side} unit base unit`}));
  fireEvent.change(screen.getByPlaceholderText('Search units...'),{target:{value:label}});
  fireEvent.keyDown(screen.getByPlaceholderText('Search units...'),{key:'Enter'});
};
const enter = value => fireEvent.change(screen.getByRole('spinbutton',{name:'Value to convert'}),{target:{value}});
const result = () => screen.getByLabelText('Converted value').textContent;

describe('unit converter',()=>{
  it('uses the shared searchable base/prefix controls and supports swap/copy', async()=>{
    const copy=vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:copy}});
    render(<UnitConverter isOpen onClose={()=>{}}/>);
    enter('2');expect(result()).toBe('2,000.000');
    fireEvent.click(screen.getByRole('button',{name:'From unit prefix'}));
    fireEvent.click(screen.getByRole('option',{name:/^Kilo k 10/}));
    expect(result()).toBe('2,000,000');
    // The copy goes into other programs, so it has no separators.
    fireEvent.click(screen.getByTitle('Copy Result'));
    expect(copy).toHaveBeenLastCalledWith('2000000');
    fireEvent.click(screen.getByTitle('Swap Units'));
    expect(Number(result())).toBe(.000002);
    fireEvent.click(screen.getByTitle('Copy Result'));
    expect(copy).toHaveBeenCalledWith(result());
    enter('');expect(result()).toBe('---');expect(screen.getByTitle('Copy Result')).toBeDisabled();
  });
  it('distinguishes absolute temperature and differences, including prefixes',()=>{
    render(<UnitConverter isOpen onClose={()=>{}}/>);
    category('Temperature');unit('From','°F');unit('To','°C');enter('32');expect(Number(result())).toBe(0);
    fireEvent.click(screen.getByRole('button',{name:'Temperature conversion'}));
    fireEvent.click(screen.getByRole('option',{name:'Temperature difference',exact:true}));
    enter('1.8');expect(Number(result())).toBe(1);
  });
  it('converts logarithmic power and labels the decibel-ratio assumption',()=>{
    render(<UnitConverter isOpen onClose={()=>{}}/>);
    category('Power');unit('From','dBm');unit('To','W');enter('30');expect(Number(result())).toBe(1);
    unit('From','W');unit('To','dBm');enter('0');
    expect(screen.getByRole('alert')).toHaveTextContent('greater than zero');expect(screen.getByTitle('Copy Result')).toBeDisabled();
    category('Ratio / unitless');unit('From','dB');unit('To','Units');enter('20');expect(Number(result())).toBe(100);
    fireEvent.click(screen.getByRole('button',{name:'Decibel ratio'}));
    fireEvent.click(screen.getByRole('option',{name:'Amplitude ratio · 20 log₁₀',exact:true}));
    expect(Number(result())).toBe(10);
  });
  it('includes custom units only from the current session and does not reset selection on additions',()=>{
    const content=units=><SessionUnitsProvider units={units}><UnitConverter isOpen onClose={()=>{}}/></SessionUnitsProvider>;
    const {rerender}=render(content(['ft^4/s','m^4/s']));
    category('Custom unit');unit('From','ft^4/s');unit('To','m^4/s');enter('1');expect(Number(result())).toBeCloseTo(.3048**4,8);
    rerender(content(['ft^4/s','m^4/s','V*A']));
    expect(screen.getByRole('button',{name:'From unit base unit'})).toHaveTextContent('ft^4/s');
    rerender(content([]));
    expect(screen.getByRole('button',{name:'From unit base unit'})).not.toHaveTextContent('ft^4/s');
    fireEvent.click(screen.getByRole('button',{name:'Conversion category'}));
    expect(screen.queryByRole('option',{name:'Custom unit',exact:true})).not.toBeInTheDocument();
  });
  it('does not start a drag when using header controls',()=>{
    const close=vi.fn();render(<UnitConverter isOpen onClose={close}/>);
    const dialog=screen.getByRole('dialog',{name:'Unit converter'});
    const original={left:dialog.style.left,top:dialog.style.top};
    fireEvent.mouseDown(screen.getByRole('button',{name:'Close unit converter'}),{button:0,clientX:440,clientY:160});
    fireEvent.mouseMove(document,{clientX:600,clientY:300});
    expect({left:dialog.style.left,top:dialog.style.top}).toEqual(original);
    fireEvent.click(screen.getByRole('button',{name:'Close unit converter'}));expect(close).toHaveBeenCalledOnce();
  });
});
