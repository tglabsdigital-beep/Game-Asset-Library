export const products=[
{id:'bread',name:'Ekmek',cost:12,price:22},
{id:'fruit',name:'Meyve',cost:18,price:32},
{id:'box',name:'Temel gıda',cost:28,price:49},
{id:'bag',name:'Atıştırmalık',cost:16,price:29},
{id:'cold',name:'Soğuk ürün',cost:32,price:55}];
export const initial=()=>({version:1,day:1,cash:2500,warehouse:[20,20,20,20,20],shelf:[8,8,8,8,8],price:products.map(p=>p.price),sales:0,revenue:0,expenses:0,staff:0,level:1,reputation:75,open:false,elapsed:0,queue:[],sold:0,completed:false});
export function load(raw){try{const s=JSON.parse(raw);if(s.version!==1||!Number.isFinite(s.cash)||s.cash<0||!['warehouse','shelf','price'].every(k=>Array.isArray(s[k])&&s[k].length===5&&s[k].every(n=>Number.isFinite(n)&&n>=0))||!Array.isArray(s.queue)||s.queue.some(i=>!Number.isInteger(i)||i<0||i>=5))return initial();return {...initial(),...s};}catch{return initial()}}
export function order(s,i){const cost=products[i].cost*10;if(s.cash<cost)return false;s.cash-=cost;s.expenses+=cost;s.warehouse[i]+=10;return true}
export function restock(s,i){const n=Math.min(8*s.level-s.shelf[i],s.warehouse[i]);if(n<=0)return false;s.warehouse[i]-=n;s.shelf[i]+=n;return true}
export function setPrice(s,i,price){if(!Number.isFinite(price))return false;s.price[i]=Math.max(products[i].cost,Math.min(products[i].price*2,Math.round(price)));return true}
export function take(s,i){if(s.shelf[i]<=0||s.queue.length>=8)return false;s.shelf[i]--;s.queue.push(i);return true}
export function checkout(s){if(!s.open||!s.queue.length)return false;const i=s.queue.shift(),p=s.price[i];s.cash+=p;s.revenue+=p;s.sales++;s.sold++;s.reputation=Math.min(100,s.reputation+0.25);return true}
export function hire(s){if(s.staff>=2||s.cash<650)return false;s.cash-=650;s.expenses+=650;s.staff++;return true}
export function expand(s){const c=s.level*1600;if(s.level>=3||s.cash<c)return false;s.cash-=c;s.expenses+=c;s.level++;return true}
export function closeDay(s){if(!s.open)return false;const payroll=90*s.staff+100*s.level;s.cash=Math.max(0,s.cash-payroll);s.expenses+=payroll;s.queue.forEach(i=>s.shelf[i]++);s.queue=[];s.open=false;s.elapsed=0;s.day++;if(s.day>=13&&s.level===3&&s.sold>=180&&s.cash>=4000)s.completed=true;return true}
