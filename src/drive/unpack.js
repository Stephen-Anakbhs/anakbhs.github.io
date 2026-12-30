// Unpacks a gzip model file. WebKit's own DecompressionStream can bring the whole page down, depending on where its
// input happens to be split, so Safari and every browser on an iPhone use the short inflater below.
const order=[16,17,18,0,8,7,9,6,10,5,11,4,12,3,13,2,14,1,15];
const more={size:[0,0,0,0,0,0,0,0,1,1,1,1,2,2,2,2,3,3,3,3,4,4,4,4,5,5,5,5,0],back:[0,0,0,0,1,1,2,2,3,3,4,4,5,5,6,6,7,7,8,8,9,9,10,10,11,11,12,12,13,13]};
const starts=(bits,first)=>bits.map(b=>{const at=first;first+=1<<b;return at;});
const from={size:starts(more.size,3),back:starts(more.back,1)};from.size[28]=258;

// Every pattern of the next `top` bits leads to its symbol, with the length of the code in the low four bits.
function codes(lengths){
  const count=new Uint16Array(16),next=new Uint16Array(16);let top=0;
  for(const n of lengths)if(n){count[n]++;if(n>top)top=n;}
  for(let n=1,c=0;n<16;n++)next[n]=c=c+count[n-1]<<1;
  const map=new Uint16Array(1<<top);
  lengths.forEach((n,symbol)=>{
    if(!n)return;
    let c=next[n]++,turned=0;for(let i=0;i<n;i++){turned=turned<<1|c&1;c>>=1;}
    for(let i=turned;i<map.length;i+=1<<n)map[i]=symbol<<4|n;
  });
  return {map,mask:map.length-1};
}
const usual=()=>[codes(Array.from({length:288},(_,i)=>i<144?8:i<256?9:i<280?7:8)),codes(Array(30).fill(5))];

export async function inflate(src){
  if(src[2]!==8||src[3])throw Error("Unknown gzip header");
  const out=new Uint8Array(new DataView(src.buffer,src.byteOffset).getUint32(src.length-4,true));
  let bit=80,at=0,last=0,since=performance.now();
  const peek=()=>{const p=bit>>>3;return (src[p]|src[p+1]<<8|src[p+2]<<16)>>>(bit&7);};
  const take=n=>{const x=peek()&(1<<n)-1;bit+=n;return x;};
  const read=({map,mask})=>{const x=map[peek()&mask];bit+=x&15;return x>>>4;};
  while(!last){
    last=take(1);const kind=take(2);
    if(kind===3||bit>>>3>=src.length)throw Error("Damaged model file");
    if(!kind){
      const p=(bit+7>>>3)+4,n=src[p-4]|src[p-3]<<8;
      out.set(src.subarray(p,p+n),at);at+=n;bit=(p+n)*8;
    }else{
      let trees;
      if(kind===1)trees=usual();
      else{
        const literals=take(5)+257,distances=take(5)+1,steps=take(4)+4,first=new Uint8Array(19),all=[];
        for(let i=0;i<steps;i++)first[order[i]]=take(3);
        const tree=codes(Array.from(first));
        while(all.length<literals+distances){
          const s=read(tree);
          if(s<16)all.push(s);
          else{const value=s===16?all[all.length-1]:0;for(let n=s===16?3+take(2):s===17?3+take(3):11+take(7);n--;)all.push(value);}
        }
        trees=[codes(all.slice(0,literals)),codes(all.slice(literals))];
      }
      const [{map,mask},distances]=trees;
      for(;;){
        const p=bit>>>3,x=map[(src[p]|src[p+1]<<8|src[p+2]<<16)>>>(bit&7)&mask],s=x>>>4;bit+=x&15;
        if(s<256){out[at++]=s;continue;}
        if(s===256)break;
        let n=from.size[s-257]+take(more.size[s-257]);const d=read(distances),back=from.back[d]+take(more.back[d]);
        for(;n--;at++)out[at]=out[at-back];
      }
    }
    // Let the page scroll and answer in between.
    if(performance.now()-since>12){await new Promise(done=>setTimeout(done));since=performance.now();}
  }
  if(at!==out.length)throw Error("Damaged model file");
  return out.buffer;
}
// Undoes the packing of the model files (pack-model.mjs in the portfolio's sources): byte planes back to numbers, differences back to values, and the long repeats copied
// in again. Any other file passes through.
const pause=()=>new Promise(done=>setTimeout(done));
export async function restore(buffer){
  if(buffer.byteLength<8||new DataView(buffer).getUint32(0,true)!==0x314b5042)return buffer;
  const src=new Uint8Array(buffer),view=new DataView(buffer);let at=4;
  const number=()=>{const n=view.getUint32(at,true);at+=4;return n;};
  const take=n=>src.subarray(at,at+=n);
  const words=n=>{const a=take(n),b=take(n),c=take(n),d=take(n),out=new Uint32Array(n);for(let i=0;i<n;i++)out[i]=a[i]|b[i]<<8|c[i]<<16|d[i]<<24;return out;};
  const spread=(out,left,copies,n)=>{
    let o=0,l=0;
    for(let i=0;i<n;i++){
      const before=copies[i],back=copies[n+i],long=copies[2*n+i];
      out.set(left.subarray(l,l+=before),o);o+=before;out.copyWithin(o,o-back,o-back+long);o+=long;
    }
    out.set(left.subarray(l),o);
  };
  const out=new ArrayBuffer(number());
  if(number()===0){
    const base=number(),kept=number(),n=number(),way=number();
    new Uint8Array(out).set(take(base));
    const left=words(kept),step=way===1?1:3;
    if(way===3)for(let i=3;i<kept;i++)left[i]^=left[i-3];
    else if(way)for(let i=step;i<kept;i++)left[i]+=left[i-step];
    await pause();
    const all=new Uint32Array(out.byteLength-base>>2);
    spread(all,left,words(3*n),n);
    const body=new Uint8Array(all.buffer);new Uint8Array(out).set(body,base);new Uint8Array(out).set(take(src.length-at),base+body.length);
  }else{
    const sizes=[number(),number()],to=new Uint8Array(out);new Uint32Array(out,0,2).set(sizes);
    let o=8;
    for(const n of sizes){
      const names=number(),kept=number(),count=number(),list=take(5*names),index=new Uint16Array(n);
      spread(index,new Uint16Array(take(2*kept).slice().buffer),words(3*count),count);
      for(let k=0;k<5;k++){const plane=k*names;for(let i=0;i<n;i++)to[o+i]=list[plane+index[i]];o+=n;}
      await pause();
    }
  }
  return out;
}
export async function unpack(file){
  const mark=new Uint8Array(await file.slice(0,2).arrayBuffer());
  if(mark[0]!==31||mark[1]!==139)return file.arrayBuffer();
  if(typeof DecompressionStream==="undefined"||/^Apple/.test(navigator.vendor))return restore(await inflate(new Uint8Array(await file.arrayBuffer())));
  return restore(await new Response(file.stream().pipeThrough(new DecompressionStream("gzip"))).arrayBuffer());
}
