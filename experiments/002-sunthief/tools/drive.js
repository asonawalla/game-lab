function drive(r,policy={}){
  const {offset=37,ax=39,at=85,horn=83,error=0}=policy;
  const h=HOPS.find(h=>r.x>=h.x-100&&r.x<h.r.a);
  if(r.form==='run'){
    if(h&&r.grounded&&r.x<h.x+12&&h.x-r.x<offset+error)r.jump();
    if(!r.grounded&&h?.long&&r.x>h.x+ax+error&&!r.spent)r.dashNow();
    if(r.grounded&&HORNS.some(a=>a>r.x&&a-r.x<horn+error))r.jump();
  }
  if(SEALS.some(p=>p>r.x&&p-r.x<at+error&&!r.broken.has(p)))r.dashNow();
  if(r.form==='last'&&r.x>BOUNDS.sun-108)r.dashNow();
  if(r.form==='wing'&&r.x>BOUNDS.flight+79){
    if(r.y-10+r.vy*.1>flightHeight(r.x+45))r.jump();else r.release();
  }
}
