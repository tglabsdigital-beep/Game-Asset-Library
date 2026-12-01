import test from 'node:test';
import assert from 'node:assert/strict';
import {createTicket,scanTicket,addChange,resetChange,canComplete} from './pos.ts';
test('cash ticket must be scanned and return exact change',()=>{let t=createTicket(0,22,0);assert.equal(t.tender,50);assert(!canComplete(t));assert.equal(addChange(t,20),t);t=scanTicket(t);assert.equal(scanTicket(t),t);for(const n of [20,5,2,1])t=addChange(t,n);assert.equal(t.change,28);assert(canComplete(t));t=addChange(t,1);assert(!canComplete(t));t=resetChange(t);assert(!canComplete(t));});
test('card transaction must be scanned and rejects change',()=>{let t=createTicket(2,49,1);assert.equal(t.method,'card');assert(!canComplete(t));t=scanTicket(t);assert(canComplete(t));assert.equal(addChange(t,5),t);});
test('invalid amount and invalid ticket fail safely',()=>{assert.throws(()=>createTicket(0,NaN,0));let t=scanTicket(createTicket(0,22,0));assert.equal(addChange(t,-1),t);assert.equal(addChange(t,3),t);assert.equal(addChange(t,100),t);});
