import assert from 'node:assert/strict';
import { mkdir,writeFile } from 'node:fs/promises';
import sharp from 'sharp';
import { prepareCatalogPhoto, maxPhotoBytes } from '../src/lib/catalog/uploads.ts';
const results=[];
const check=async(name,fn)=>{await fn();results.push({name,status:'passed'});console.log('PASS '+name);};
const source=sharp({create:{width:3200,height:1600,channels:3,background:'#bb351b'}});
const file=(bytes,name,mime)=>new File([bytes],name,{type:mime});
try {
 await check('Actual JPEG, PNG and WebP decode and normalize to bounded WebP without metadata',async()=>{
  for(const [format,mime,extension] of [['jpeg','image/jpeg','jpg'],['png','image/png','png'],['webp','image/webp','webp']]) {
   const bytes=await source.clone().toFormat(format).withMetadata({orientation:6}).toBuffer();
   const result=await prepareCatalogPhoto(file(bytes,'photo.'+extension,mime));assert.ok(result);
   const info=await sharp(result).metadata();assert.equal(info.format,'webp');assert.ok(info.width<=2400&&info.height<=2400);assert.equal(info.exif,undefined);assert.equal(info.orientation,undefined);
  }
 });
 const jpeg=await source.clone().jpeg().toBuffer();
 await check('MIME, extension, empty, renamed SVG and corrupt signatures refused',async()=>{
  for(const item of [file(jpeg,'image.png','image/png'),file(jpeg,'image.svg','image/jpeg'),file(Buffer.from('<svg/>'),'image.png','image/png'),file(Buffer.from([137,80,78,71,13,10,26,10,0]),'image.png','image/png'),file(Buffer.alloc(0),'image.jpg','image/jpeg')]) assert.equal(await prepareCatalogPhoto(item),null);
 });
 await check('Oversized input and traversal names refused before decoding',async()=>{
  assert.equal(await prepareCatalogPhoto(file(Buffer.alloc(maxPhotoBytes+1),'image.png','image/png')),null);
  assert.equal(await prepareCatalogPhoto(file(jpeg,'../image.jpg','image/jpeg')),null);
  assert.equal(await prepareCatalogPhoto(file(jpeg,'folder\\image.jpg','image/jpeg')),null);
 });
 await mkdir('test-results',{recursive:true});await writeFile('test-results/catalog-upload.json',JSON.stringify({results},null,2));
} catch(error) {console.error('Image validation test failed: '+error.name);process.exitCode=1;}
