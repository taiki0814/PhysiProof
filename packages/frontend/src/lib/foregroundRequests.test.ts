import {describe,it,expect} from 'vitest';
import {foregroundRequests} from './foregroundRequests';
describe('foreground request ownership across screen-off',()=>{
  it('ignores a paused response even after the page becomes visible and a new request begins',()=>{
    let visible=true;const requests=foregroundRequests(()=>visible);
    const old=requests.begin()!;expect(requests.begin()).toBeNull();
    visible=false;requests.invalidate();expect(requests.current(old)).toBe(false);expect(requests.begin()).toBeNull();
    visible=true;requests.invalidate();const fresh=requests.begin()!;
    requests.end(old);expect(requests.begin()).toBeNull();expect(requests.current(old)).toBe(false);expect(requests.current(fresh)).toBe(true);
    requests.end(fresh);expect(requests.begin()).not.toBeNull();
  });
  it('invalidates pending callbacks on unmount or explicit disconnection',()=>{
    const requests=foregroundRequests(()=>true);const old=requests.begin()!;requests.invalidate();expect(requests.current(old)).toBe(false);
  });
});
