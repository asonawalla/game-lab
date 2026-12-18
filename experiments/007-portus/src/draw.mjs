import { goods } from './puzzles.mjs'

export const icon = name => '<svg class="icon" aria-hidden="true"><use href="#i-' + name + '"/></svg>'
export const sprite = id => '<span aria-hidden="true" class="sprite s' + id + '"></span>'
export const portrait = id => '<span aria-hidden="true" class="portrait p' + id + '"></span>'

// Trace the perimeter of each polyomino. A single rounded contour and
// raised bevel keep a load visibly connected, even in a crowded hold.
function outline({ cells }) {
  const border = new Map()
  for (const [x,y] of cells) {
    const corners = [[x,y],[x+1,y],[x+1,y+1],[x,y+1]]
    for (let i=0;i<4;i++) {
      const a=corners[i], b=corners[(i+1)%4]
      if (!border.delete(b+'_'+a)) border.set(a+'_'+b,[a,b])
    }
  }
  const edges = new Map([...border.values()].map(([a,b])=>[a.toString(),b]))
  const points = []
  let p = border.values().next().value[0]
  for(let i=0; i<border.size; i++) {
    points.push(p)
    p = edges.get(p.toString())
  }
  const turn = (a,b) => [b[0]-a[0],b[1]-a[1]]
  let path = ''
  points.forEach((v,i) => {
    const before = turn(points[(i+points.length-1)%points.length],v)
    const after = turn(v,points[(i+1)%points.length])
    if (String(before) === String(after)) return
    const x = v[0]*100 - (before[1]+after[1])*3
    const y = v[1]*100 + (before[0]+after[0])*3 - 2
    const r = before[0]*after[1]-before[1]*after[0] > 0 ? 13 : 7
    path += (path?' L':'M')+(x-before[0]*r)+' '+(y-before[1]*r)
      +' Q'+x+' '+y+' '+(x+after[0]*r)+' '+(y+after[1]*r)
  })
  return path+' Z'
}

const paths = new WeakMap()
let instance = 0

export function tile(load, rotation, style='', state='') {
  const [, img, light, mid, shadow] = goods[load.kind]
  const shape = load.turns[rotation]
  const {cells,width:w,height:h} = shape
  if (!paths.has(shape)) paths.set(shape, outline(shape))
  const d = paths.get(shape)
  const id = 'paint'+(++instance)
  const place = '--ratio:'+(w/h)+';--span:'+w+';--depth:'+Math.max(h,2)+';'+style
  const stroke = state === 'hinted' ? '#fffde3' : state === 'valid' ? '#afffcb' : state === 'invalid' ? '#9f1c12' : shadow
  const face = state === 'hinted' ? 'stroke-dasharray="12 8"' : ''
  const seam = cells.map(([x,y]) => {
    let path = ''
    if (cells.some(([a,b]) => a===x+1 && b===y))
      path+='M'+((x+1)*100)+' '+(y*100+10)+'v76'
    if (cells.some(([a,b]) => a===x && b===y+1))
      path+='M'+(x*100+12)+' '+((y+1)*100-2)+'h76'
    return path
  }).join('')
  return '<span class="piece '+load.kind+' '+state+'" style="'+place+'" aria-hidden="true">'+
    '<svg viewBox="0 0 '+(w*100)+' '+(h*100)+'" preserveAspectRatio="none" xmlns="http://www.w3.org/2000/svg">'+
    '<defs><linearGradient id="'+id+'" x1="0" x2=".19" y1="0" y2="1"><stop stop-color="'+light+'"/><stop offset="1" stop-color="'+mid+'"/></linearGradient></defs>'+
    '<path d="'+d+'" fill="'+shadow+'" stroke="'+shadow+'" stroke-width="5" transform="translate(0 4)"/>'+
    '<path d="'+d+'" fill="url(#'+id+')" stroke="'+stroke+'" stroke-width="'+(state==='hinted'?6:4)+'" '+face+'/>'+
    '<path d="'+d+'" fill="none" stroke="#fff2bb" stroke-width="2" stroke-opacity=".65" transform="translate(0 2)"/>'+
    (seam ? '<path d="'+seam+'" fill="none" stroke="'+shadow+'" stroke-opacity=".25" stroke-width="2"/>' : '')+
    '</svg>'+
    cells.map(([x,y])=>'<span class="sprite s'+img+'" style="width:'+(82/w)+'%;height:'+(82/h)+'%;left:'+((x+.09)*100/w)+'%;top:'+((y+.068)*100/h)+'%"></span>').join('')+
    '</span>'
}

export function deckTile(deck, pos, state='') {
  const {id,x,y,r} = pos, load = deck.loads[id], shape = load.turns[r]
  const style = 'left:'+x*100/deck.cols+'%;top:'+y*100/deck.rows+
    '%;width:'+shape.width*100/deck.cols+'%;height:'+shape.height*100/deck.rows+'%'
  return tile(load,r,style,state)
}

// A small geographic diagram, shared by the map question and the journal.
// Shipping lines are schematic. The marker coordinates use the projection
// of the bundled Natural Earth land outline in art/coast.svg.
export function chart(ports, interactive=false) {
  const dots = ports.map((p,i)=>
    '<g class="route route-'+i+'"><path d="'+p.path+'" class="course"/><path d="M'+p.x+' '+p.y+'L'+p.labelX*10+' '+p.labelY*4.6+'" stroke="#623116" stroke-width="3"/><circle cx="'+p.x+'" cy="'+p.y+'" r="10" class="port-mark"/></g>'
  ).join('')
  return '<svg class="med" aria-hidden="true" viewBox="0 0 1000 460" xmlns="http://www.w3.org/2000/svg">'+
    '<defs><pattern id="ripples" width="64" height="36" patternUnits="userSpaceOnUse"><path d="M3 9q6 5 12 0t12 0M35 27q6 5 12 0t12 0" stroke="#e7f2dc" stroke-width="1.5" fill="none"/></pattern></defs>'+
    '<rect width="1000" height="460" fill="url(#ripples)" opacity=".4"/>'+
    '<use href="#coastline" fill="#f7db94" stroke="#ffedbb" stroke-width="9" stroke-linejoin="round" opacity=".65"/>'+
    '<use href="#coastline" stroke="#a46c39" stroke-width="2.5" stroke-linejoin="round" fill="#edd18e"/>'+
    (interactive?dots:'')+
    '<path d="M485 99l6 12 15 2-11 10 3 15-13-8-13 8 3-15-11-10 15-2z" fill="#a3241c" stroke="#fff1b1" stroke-width="3"/>'+
    '<text class="port-label" x="485" y="85" text-anchor="middle">Portus</text>'+
    '<g transform="translate(100 374)" fill="#875328" stroke="#875328">'+
    '<circle r="38" fill="none" stroke-width="2"/><circle r="31" fill="none"/>'+
    '<path d="M0-53 10-10 49 0 10 10 0 49-10 10-49 0-10-10z"/>'+
    '<path d="M0-53 10-10 0 0ZM0 0 49 0 10 10ZM0 0 0 49-10 10ZM0 0-49 0-10-10Z" fill="#fae2ae"/>'+
    '</g></svg>'
}

export function basin(n) {
  const water=[
    '<path d="M25 8h50l21 35-21 35H25L4 43Z"/>',
    '<circle cx="50" cy="43" r="36"/>',
    '<path d="M14 7h72v72H14Z"/>',
  ][n]
  return '<svg class="basin" aria-hidden="true" viewBox="0 0 100 86"><g stroke-linejoin="round" fill="#278699" stroke="#eeb85d" stroke-width="6">'+water+'</g><g fill="none" stroke="#fff1c4" stroke-width="2">'+water+'</g><use href="#i-ship" x="33" y="24" width="34" height="34" color="#fff3c8" stroke="currentColor" fill="none"/></svg>'
}
