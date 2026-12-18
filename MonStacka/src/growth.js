import {missions} from './content.js';

// Each room after Containment acquires one more fitted graft. The last
// rooms also exchange the return lines and finally the two deck harnesses.
const first=missions.findIndex(m=>m.id==='2.1');
export const growthAt=room=>Math.max(0,room-first+1)/(missions.length-first);
