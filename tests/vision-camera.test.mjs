import test from "node:test";
import assert from "node:assert/strict";
import {changedRatio,nextEpisode} from "../lib/vision-motion.ts";
import {decodeHelmetOutput} from "../lib/helmet-detector.ts";
const half=[{x:0,y:0},{x:.5,y:0},{x:.5,y:1},{x:0,y:1}];
test("movement wholly outside the polygon does not activate the alarm",()=>{
 const old=new Uint8ClampedArray(8*4*4),frame=old.slice();
 for(let y=0;y<4;y++)for(let x=4;x<8;x++)for(let c=0;c<3;c++)frame[(8*y+x)*4+c]=255;
 assert.equal(changedRatio(frame,old,8,4,half),0);
 frame[0]=frame[1]=frame[2]=255;
 assert.equal(changedRatio(frame,old,8,4,half),25);
});
test("one event per sustained episode; clears after quiet and rearms",()=>{
 let e=nextEpisode({active:false,quiet:0},true);
 assert.equal(e.started,true);
 e=nextEpisode(e,true);assert.equal(e.started,false);
 for(let i=0;i<2;i++){e=nextEpisode(e,false);assert.equal(e.active,true)}
 e=nextEpisode(e,false);assert.equal(e.active,false);
 assert.equal(nextEpisode(e,true).started,true);
});
const geometry={width:640,height:360,drawWidth:640,drawHeight:360,padX:0,padY:140};
const decode=(yes,no)=>decodeHelmetOutput(Float32Array.from([320,320,80,80,yes,no]),[1,6,1],geometry);
test("PPE adapter handles explicit classes, rejects ambiguity and absence",()=>{
 assert.equal(decode(.92,.10)[0].label,"helmet");
 assert.equal(decode(.10,.92)[0].label,"no_helmet");
 assert.equal(decode(.73,.69)[0].label,"unknown");
 assert.deepEqual(decode(.12,.2),[]);
 assert.equal(decode(.92,.10)[0].x,.4375);
 assert.throws(()=>decodeHelmetOutput(new Float32Array(0),[1,1,0],geometry));
});
