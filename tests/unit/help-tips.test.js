// @vitest-environment jsdom
import {describe,it,expect} from 'vitest';
import '../../help-tips.js';

describe('tap and keyboard help tips',()=>{
 it('locks one tip without toggling its parent checkbox and closes with Escape',()=>{
  document.body.innerHTML='<label><input type="checkbox" id="heat"><span class="help-tip" data-tip="Explains distortion">Distortion</span></label><span class="help-tip" data-tip="Another explanation">Other</span>';
  const [first,second]=document.querySelectorAll('.help-tip');
  TexasHelpTips.init(document);
  first.click();
  expect(first.getAttribute('aria-expanded')).toBe('true');
  expect(document.getElementById('heat').checked).toBe(false);
  second.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true,cancelable:true}));
  expect(first.getAttribute('aria-expanded')).toBe('false');
  expect(second.getAttribute('aria-expanded')).toBe('true');
  document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}));
  expect(second.getAttribute('aria-expanded')).toBe('false');
 });
});
