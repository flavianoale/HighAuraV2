export function clamp(n:number,a:number,b:number){ return Math.max(a, Math.min(b,n)) }
export function daysBetween(a:number,b:number){ return Math.floor(Math.abs(b-a)/(24*60*60*1000)) }
