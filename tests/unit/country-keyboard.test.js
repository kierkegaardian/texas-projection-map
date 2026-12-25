// @vitest-environment jsdom
import {describe,it,expect,vi} from 'vitest';
import '../../country-keyboard.js';

function fixture() {
    const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');
    const paths=['Albania','Brazil','Canada'].map(name=>{
        const path=document.createElementNS('http://www.w3.org/2000/svg','path');
        path.__data__={properties:{name}};
        path.setAttribute('d','M0 0L1 1');
        svg.append(path);
        return path;
    });
    document.body.replaceChildren(svg);
    const activate=vi.fn();
    const control=TexasCountryKeyboard.create(paths,activate);
    return {paths,activate,control};
}

describe('country keyboard access',()=>{
    it('keeps one tab stop, browses visible paths and activates by keyboard',()=>{
        const {paths,activate,control}=fixture();
        expect(paths.map(path=>path.tabIndex)).toEqual([0,-1,-1]);
        expect(paths[0].getAttribute('aria-label')).toBe('Select Albania on map');
        paths[0].focus();
        paths[0].dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowRight',bubbles:true}));
        expect(document.activeElement).toBe(paths[1]);
        expect(paths.map(path=>path.tabIndex)).toEqual([-1,0,-1]);
        paths[1].dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true}));
        expect(activate).toHaveBeenCalledWith(paths[1]);
        control.setSelected(paths[1].__data__);
        expect(paths.map(path=>path.getAttribute('aria-pressed'))).toEqual(['false','true','false']);
        control.dispose();
    });

    it('skips paths without geometry and refreshes the accessible name',()=>{
        const {paths,control}=fixture();
        paths[1].setAttribute('d','');
        paths[2].__data__={properties:{name:'Chile'}};
        control.refresh();
        paths[0].dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowRight',bubbles:true}));
        expect(document.activeElement).toBe(paths[2]);
        expect(paths[2].getAttribute('aria-label')).toBe('Select Chile on map');
    });
});
