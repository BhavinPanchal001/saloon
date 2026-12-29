// Local-process protection in addition to the shared database challenge attempt counter.
// A multi-instance deployment also needs a shared/gateway rate limiter and explicitly trusted proxy settings.
function authRateLimit({windowMs=10*60*1000,perIdentity=20,perAccount=40,perIP=150,maxKeys=20000,now=Date.now}={}) {
  const counts=new Map();
  let lastCleanup=0;
  return (req,res,next)=>{
    const time=now();
    if(time-lastCleanup>=windowMs || counts.size>=maxKeys){
      for(const [k,v] of counts) if(v.until<=time) counts.delete(k);
      lastCleanup=time;
    }
    const ip=String(req.ip || req.socket?.remoteAddress || 'unknown').slice(0,128);
    const email=typeof req.body?.email==='string' ? req.body.email.trim().toLowerCase().slice(0,150) : '';
    const keys=[[`ip:${ip}`,perIP],[`identity:${ip}:${email}`,perIdentity]];
    if(email) keys.push([`account:${email}`,perAccount]);
    for(const [key,max] of keys){
      let row=counts.get(key);
      if(!row || row.until<=time){
        if(!row && counts.size>=maxKeys){res.set('Retry-After',String(Math.ceil(windowMs/1000)));return res.status(429).json({message:'Too many sign-in requests. Try again later.'});}
        row={count:0,until:time+windowMs};counts.set(key,row);
      }
      if(row.count>=max){res.set('Retry-After',String(Math.max(1,Math.ceil((row.until-time)/1000))));return res.status(429).json({message:'Too many sign-in requests. Try again later.'});}
      row.count++;
    }
    next();
  };
}
module.exports={authRateLimit};
