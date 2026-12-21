import {sha256Bytes} from './eodIntegrity.js';
// Strict bounded single-file exchange ZIP reader; native browser decompression,
// no filesystem extraction, no third-party runtime or remote network access.
const MAX=16*1024*1024;
function crc32(bytes){
  let crc=-1;
  for(const byte of bytes){crc^=byte;for(let i=0;i<8;i++)crc=(crc>>>1)^((crc&1)?0xedb88320:0);}
  return (crc^-1)>>>0;
}
export async function decodeBhavcopyFile(file){
  if(!file||file.size<1||file.size>MAX)throw new Error('Choose a nonempty report ≤16 MiB');
  const bytes=new Uint8Array(await file.arrayBuffer());
  const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength),u16=i=>view.getUint16(i,true),u32=i=>view.getUint32(i,true);
  let csv=bytes,inner=file.name;
  const zip=file.name.toLowerCase().endsWith('.zip');
  if(!zip&&bytes[0]===0x50&&bytes[1]===0x4b)throw new Error('ZIP transport requires its original .zip filename');
  if(zip){
    if(bytes.length<22)throw new Error('Invalid ZIP');
    let end=-1;
    for(let i=bytes.length-22;i>=Math.max(0,bytes.length-65557);i--)if(u32(i)===0x06054b50&&i+22+u16(i+20)===bytes.length){end=i;break;}
    if(end<0||u16(end+4)||u16(end+6)||u16(end+8)!==1||u16(end+10)!==1)throw new Error('ZIP must contain exactly one report');
    const central=u32(end+16),centralSize=u32(end+12);
    if(central+centralSize!==end||central+46>end||u32(central)!==0x02014b50)throw new Error('Invalid ZIP directory');
    const flag=u16(central+8),method=u16(central+10),expectedCRC=u32(central+16),size=u32(central+20),plain=u32(central+24);
    const nlen=u16(central+28),extra=u16(central+30),comment=u16(central+32),offset=u32(central+42);
    if(flag&1||![0,8].includes(method)||plain<1||plain>MAX||size>MAX||central+46+nlen+extra+comment!==end||offset+30>central||u32(offset)!==0x04034b50)throw new Error('Encrypted, oversized or unsupported ZIP');
    inner=new TextDecoder('utf-8',{fatal:true}).decode(bytes.subarray(central+46,central+46+nlen));
    if(!/^[^/\\]+\.csv$/i.test(inner))throw new Error('ZIP must contain one named CSV (no folders)');
    if(u16(offset+6)!==flag||u16(offset+8)!==method)throw new Error('ZIP header mismatch');
    const localNameLength=u16(offset+26),dataStart=offset+30+localNameLength+u16(offset+28);
    const localName=new TextDecoder('utf-8',{fatal:true}).decode(bytes.subarray(offset+30,offset+30+localNameLength));
    if(localName!==inner||dataStart+size>central)throw new Error('ZIP file bounds or name mismatch');
    const compressed=bytes.subarray(dataStart,dataStart+size);
    if(method===0)csv=compressed;
    else {
      const reader=new Blob([compressed]).stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader();
      const chunks=[];let total=0;
      try{
        while(true){const {done,value}=await reader.read();if(done)break;total+=value.length;if(total>plain||total>MAX){await reader.cancel();throw new Error('ZIP expanded past declared size');}chunks.push(value);}
      }finally{reader.releaseLock();}
      csv=new Uint8Array(total);let at=0;for(const chunk of chunks){csv.set(chunk,at);at+=chunk.length;}
    }
    if(csv.length!==plain||crc32(csv)!==expectedCRC)throw new Error('ZIP size or CRC mismatch');
  }
  const digest=await sha256Bytes(csv),archiveDigest=csv===bytes?digest:await sha256Bytes(bytes);
  return {text:new TextDecoder('utf-8',{fatal:true}).decode(csv),digest,archiveDigest,archiveBytes:bytes.length,decodedBytes:csv.length,inner,fileName:file.name};
}
