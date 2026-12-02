import { afterEach, expect, it, vi } from 'vitest';
import { measureQualifierColumnWidths } from './measureQualifierColumnWidths';
afterEach(()=>{document.body.replaceChildren();vi.restoreAllMocks();});

it('measures automatic names and buttons together, caches unchanged rows, and leaves manual columns alone',()=>{
  const table=document.createElement('table');
  table.innerHTML='<tbody><tr><td data-qualifier-cell="1" style="padding:0 8px"><div class="range-row-cell"><div class="inline-range-editor"><textarea class="inline-qualifier-input">Test7</textarea></div><span class="range-row-controls"><button>+ Qual</button><button>+</button><button>x</button></span></div></td><td data-qualifier-cell="2"><div class="range-row-cell">Manual narrow name</div></td></tr></tbody>';
  document.body.appendChild(table);
  const reads=vi.spyOn(HTMLElement.prototype,'offsetWidth','get').mockImplementation(function(){
    return this.classList.contains('range-row-cell') ? 100+(this.querySelector('textarea')?.value.length || 0)*8 : 0;
  });
  const cache=new WeakMap();
  expect(measureQualifierColumnWidths(table,['qualifier'],cache)).toEqual({qualifier:158});
  expect(reads).toHaveBeenCalledOnce();
  expect(document.body.children).toHaveLength(1);
  expect(measureQualifierColumnWidths(table,['qualifier'],cache)).toEqual({qualifier:158});
  expect(reads).toHaveBeenCalledOnce();
  table.querySelector('textarea').value='A longer qualifier name';
  expect(measureQualifierColumnWidths(table,['qualifier'],cache).qualifier).toBe(118+23*8);
  expect(reads).toHaveBeenCalledTimes(2);
  expect(measureQualifierColumnWidths(table,[],cache)).toEqual({});
  expect(document.body.children).toHaveLength(1);
});
