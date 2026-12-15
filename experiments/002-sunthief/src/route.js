// Coordinates are distances along a single authored route. Platforms share
// their height functions with the renderer, including the moving spine.
const ROOFS=[
  [-500,460,219], [532,1080,205], [1165,1438,221], [1524,2040,194],
  [2140,2446,211], [2536,3168,192], [3256,3680,216],
  [3780,4136,195], [4222,4660,176], [4760,5090,198], [5280,5790,210],
  [5890,6400,196], [6506,6790,207], [6970,7520,188]
].map(([a,b,y],id)=>({a,b,y,id,kind:id<7?'roof':'lantern'}));
const BOUNDS={bell:3595,flight:7430,fold:11060,land:11360,head:14390,leap:14630,sun:14945};
const SEALS=[802,1764,2810,4465,6144,8840,10844,12005,12884,13506,14252];
const HORNS=[11655,12323,12586,13221,13804,14046];
const HOOPS=[
  [7910,213,79],[8280,106,63],[8580,174,69],[9140,218,62],
  [9620,108,60],[9930,195,54],[10250,101,54],[10575,183,60]
].map(([x,y,r])=>({x,y,r}));
const SAVES=[0,1169,2145,3262,3810,4775,5370,6512,7070,7565,9240,11360,12102,12968,13600];
const isFlying=x=>x>=BOUNDS.flight&&x<BOUNDS.fold;
const flow=x=>157+smooth(1350,4000,x)*19+smooth(6530,7860,x)*12+smooth(10500,12400,x)*15;
const flightHeight=(x)=>{
  const nodes=[[BOUNDS.flight,170],...[...HOOPS.map(h=>[h.x,h.y])],[BOUNDS.fold,152]];
  for(let i=1;i<nodes.length;i++)if(x<=nodes[i][0]){
    let [x1,y1]=nodes[i-1],[x2,y2]=nodes[i];
    return lerp(y1,y2,smooth(x1,x2,x));
  }
  return 152;
};
function spineY(x,t) {
  const peak=smooth(14100,14424,x);
  return 223-peak*53+smooth(14420,14610,x)*25+
    (1-peak)*(sin(x*.009+t*2.9)*13+sin(x*.019+t*3.2)*5)+sin(t*2)*4;
}
function ledgeY(o,t){
  return o.y+(o.kind==='lantern'?sin(t*1.68+o.id*4.38)*5:0);
}
function floorAt(x,t,lip=0) {
  if(x>BOUNDS.fold)return spineY(x,t);
  if(x>BOUNDS.flight)return null;
  for(const o of ROOFS)if(x>=o.a-lip&&x<=o.b+lip)return ledgeY(o,t);
  return null;
}
const HOPS=ROOFS.slice(0,-1).filter(o=>o.id!==6).map(o=>({
  x:o.b,y:o.y,r:ROOFS[o.id+1],long:ROOFS[o.id+1].a-o.b>145
}));
const notes=[];
function cluster(coords,kind='fixed'){
  coords.forEach(([x,y],i)=>notes.push({x,y,kind,n:i}));
}
for(const hop of HOPS){
  const center=(hop.x+hop.r.a)/2,dy=hop.r.y-hop.y;
  if(hop.long)cluster([[-74,-56],[-40,-69],[0,-74],[39,-70],[75,-57]].map(([u,v])=>[center+u,hop.y+dy*(u+95)/190+v]));
  else cluster([[-42,-47],[0,-72],[42,-47]].map(([u,v])=>[center+u,hop.y+dy*(u+55)/110+v]));
}
cluster([[181,203],[213,203],[245,203]]);
cluster([[3658,99],[3718,77],[3780,95]]);
for(const [p,y] of [[802,205],[1764,194],[2810,192],[4465,176],[6144,196]]){
  cluster([[p+48,y-15],[p+78,y-15],[p+108,y-15]]);
}
for(const h of HOOPS){
  cluster([[h.x-79,flightHeight(h.x-79)],[h.x,h.y],[h.x+79,flightHeight(h.x+79)]]);
}
for(const x of HORNS)cluster([[-47,-58],[0,-72],[47,-58]].map(([u,v])=>[x+u,v]),'spine');
for(const x of SEALS.filter(x=>x>BOUNDS.land))cluster([[x+47,-16],[x+82,-16]],'spine');
cluster([[14402,-15],[14450,-15],[14498,-15],[14546,-15]],'spine');
notes.sort((a,b)=>a.x-b.x);
const noteY=(n,t)=>n.y+(n.kind==='spine'?spineY(n.x,t):0);
function nextTrial(x){
  let obj={x:1e6,type:''};
  const check=(at,type,y=200)=>{
    if(at>=x&&at<obj.x)obj={x:at,y,type};
  };
  for(const h of HOPS)check(h.x,h.long?'long':'jump',h.y);
  for(const h of HOOPS)check(h.x,'fly',h.y);
  for(const h of HORNS)check(h,'horn');
  for(const h of SEALS)check(h,'dash');
  check(BOUNDS.sun,'sun');
  return obj;
}
