export const products=[
{id:'bread',name:'Ekmek',cost:12,price:22},
{id:'fruit',name:'Meyve',cost:18,price:32},
{id:'box',name:'Temel gıda',cost:28,price:49},
{id:'bag',name:'Atıştırmalık',cost:16,price:29},
{id:'cold',name:'Soğuk ürün',cost:32,price:55}];
export const DAY_SECONDS=90;
export const initial=()=>({version:1,day:1,cash:2500,warehouse:[20,20,20,20,20],shelf:[8,8,8,8,8],price:products.map(p=>p.price),sales:0,revenue:0,expenses:0,staff:0,stockStaff:0,level:1,reputation:75,open:false,elapsed:0,queue:[],sold:0,completed:false,daySales:0,dayRevenue:0,dayExpenses:0,history:[],lost:0});
const integer=(v,min,max)=>Number.isInteger(v)&&v>=min&&v<=max;
export function load(raw){try{const s={...initial(),...JSON.parse(raw)};if(s.version!==1||!Number.isFinite(s.cash)||s.cash<0||!integer(s.level,1,3)||!integer(s.staff,0,2)||!integer(s.stockStaff,0,2)||!integer(s.day,1,1e8)||!['warehouse','shelf','price'].every(k=>Array.isArray(s[k])&&s[k].length===5&&s[k].every(n=>integer(n,0,1e8)))||!Array.isArray(s.queue)||s.queue.length>8||s.queue.some(i=>!integer(i,0,4))||!Array.isArray(s.history)||!Number.isFinite(s.elapsed)||s.elapsed<0)return initial();return s}catch{return initial()}}
function spend(s,c){if(s.cash<c)return false;s.cash-=c;s.expenses+=c;s.dayExpenses+=c;return true}
export function order(s,i){if(!products[i]||!spend(s,products[i].cost*10))return false;s.warehouse[i]+=10;return true}
export function capacity(s,i){return 8*s.level-s.queue.filter(x=>x===i).length}
export function restock(s,i){if(!products[i])return false;const n=Math.min(capacity(s,i)-s.shelf[i],s.warehouse[i]);if(n<=0)return false;s.warehouse[i]-=n;s.shelf[i]+=n;return true}
export function setPrice(s,i,price){if(!products[i]||!Number.isFinite(price))return false;s.price[i]=Math.max(products[i].cost,Math.min(products[i].price*2,Math.round(price)));return true}
export function take(s,i){if(!s.open||!products[i]||s.shelf[i]<=0||s.queue.length>=8)return false;s.shelf[i]--;s.queue.push(i);return true}
export function checkout(s){if(!s.open||!s.queue.length)return false;const i=s.queue.shift(),p=s.price[i];s.cash+=p;s.revenue+=p;s.dayRevenue+=p;s.sales++;s.daySales++;s.sold++;s.reputation=Math.min(100,s.reputation+.25);return true}
export function abandon(s,index){if(!integer(index,0,s.queue.length-1))return false;const [i]=s.queue.splice(index,1);s.shelf[i]++;s.lost++;s.reputation=Math.max(0,s.reputation-1.2);return true}
export function hire(s){if(s.staff>=2||!spend(s,650))return false;s.staff++;return true}
export function hireStocker(s){if(s.stockStaff>=2||!spend(s,550))return false;s.stockStaff++;return true}
export function stockingTarget(s){return products.map((_,i)=>i).filter(i=>s.warehouse[i]>0&&s.shelf[i]<capacity(s,i)).sort((a,b)=>s.shelf[a]/Math.max(1,capacity(s,a))-s.shelf[b]/Math.max(1,capacity(s,b))||a-b)[0]??-1}
export function expand(s){if(s.level>=3||!spend(s,s.level*1600))return false;s.level++;return true}
export function closeDay(s){if(!s.open)return false;const payroll=90*s.staff+75*s.stockStaff+100*s.level;const paid=Math.min(s.cash,payroll);spend(s,paid);if(paid<payroll)s.reputation=Math.max(0,s.reputation-5);s.queue.forEach(i=>s.shelf[i]++);s.queue=[];s.history.push({day:s.day,sales:s.daySales,revenue:s.dayRevenue,expenses:s.dayExpenses,net:s.dayRevenue-s.dayExpenses,cash:s.cash});s.history=s.history.slice(-30);s.daySales=s.dayRevenue=s.dayExpenses=0;s.open=false;s.elapsed=0;s.day++;if(s.day>=13&&s.level===3&&s.sold>=180&&s.cash>=4000)s.completed=true;return true}
