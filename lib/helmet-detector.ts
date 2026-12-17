export type HelmetDetection = {x:number;y:number;width:number;height:number;label:"helmet"|"no_helmet"|"unknown";confidence:number};
export const helmetModelConfigured = Boolean(process.env.NEXT_PUBLIC_HELMET_ONNX_PATH);

type Geometry = {width:number;height:number;drawWidth:number;drawHeight:number;padX:number;padY:number};
const clamp = (value:number) => Math.max(0,Math.min(1,value));

export function helmetIoU(a:HelmetDetection,b:HelmetDetection) {
  const w=Math.max(0,Math.min(a.x+a.width,b.x+b.width)-Math.max(a.x,b.x));
  const h=Math.max(0,Math.min(a.y+a.height,b.y+b.height)-Math.max(a.y,b.y));
  return w*h/Math.max(1e-8,a.width*a.height+b.width*b.height-w*h);
}

export function decodeHelmetOutput(data:Float32Array,dims:readonly number[],frame:Geometry) {
  if(dims.length!==3||dims[0]!==1||dims[1]!==6||!Number.isInteger(dims[2])||dims[2]<1||dims[2]>30000||data.length!==6*dims[2])
    throw new Error("Модель касок несовместима: ожидается выход [1, 6, N].");
  const count=dims[2],candidates:HelmetDetection[]=[];
  for(let i=0;i<count;i++){
    const x=data[i],y=data[count+i],w=data[2*count+i],h=data[3*count+i],yes=data[4*count+i],no=data[5*count+i];
    if(![x,y,w,h,yes,no].every(Number.isFinite)||w<=0||h<=0||yes<0||no<0||yes>1||no>1)continue;
    const confidence=Math.max(yes,no);if(confidence<.45)continue;
    const left=clamp((x-w/2-frame.padX)/frame.drawWidth),right=clamp((x+w/2-frame.padX)/frame.drawWidth);
    const top=clamp((y-h/2-frame.padY)/frame.drawHeight),bottom=clamp((y+h/2-frame.padY)/frame.drawHeight);
    if((right-left)*frame.width<16||(bottom-top)*frame.height<16)continue;
    const label=confidence<.65||Math.abs(yes-no)<.15?"unknown":yes>no?"helmet":"no_helmet";
    candidates.push({x:left,y:top,width:right-left,height:bottom-top,label,confidence});
  }
  const kept:HelmetDetection[]=[];
  for(const candidate of candidates.sort((a,b)=>b.confidence-a.confidence).slice(0,100)){
    const same=kept.find(item=>helmetIoU(item,candidate)>=.5);
    if(!same){if(kept.length<12)kept.push(candidate)}
    else if(same.label!=="unknown"&&candidate.label!=="unknown"&&same.label!==candidate.label&&same.confidence-candidate.confidence<.15)
      same.label="unknown";
  }
  return kept;
}

export async function createHelmetDetector(){
  const path=process.env.NEXT_PUBLIC_HELMET_ONNX_PATH;
  if(!path)throw new Error("Модель распознавания касок не настроена.");
  const url=new URL(path,window.location.href);
  if(url.origin!==window.location.origin||!url.pathname.startsWith("/models/")||!url.pathname.endsWith(".onnx"))
    throw new Error("Нужен файл ONNX из /models/ на этом сайте.");
  const size=Number(process.env.NEXT_PUBLIC_HELMET_ONNX_SIZE||640);
  if(![320,416,512,640].includes(size))throw new Error("Неверный размер входа модели касок.");
  const ort=await import("onnxruntime-web");
  ort.env.wasm.numThreads=1;
  const session=await ort.InferenceSession.create(url.href,{executionProviders:["wasm"]});
  if(session.inputNames.length!==1||session.outputNames.length!==1){await session.release();throw new Error("Ожидается один вход и один выход модели касок.")}
  const canvas=document.createElement("canvas");canvas.width=canvas.height=size;
  const ctx=canvas.getContext("2d",{willReadFrequently:true});
  if(!ctx){await session.release();throw new Error("Не удалось подготовить анализ видео.")}
  const plane=size*size,input=new Float32Array(3*plane);
  let busy=false,closed=false;
  return {
    async detect(frame:HTMLCanvasElement){
      const {width,height}=frame;
      if(closed||busy||!width||!height)return [];
      busy=true;
      try{
        const scale=Math.min(size/width,size/height),drawWidth=Math.max(1,Math.round(width*scale)),drawHeight=Math.max(1,Math.round(height*scale));
        const padX=Math.floor((size-drawWidth)/2),padY=Math.floor((size-drawHeight)/2);
        ctx.fillStyle="#727272";ctx.fillRect(0,0,size,size);ctx.drawImage(frame,padX,padY,drawWidth,drawHeight);
        const {data}=ctx.getImageData(0,0,size,size);
        for(let i=0;i<plane;i++){input[i]=data[4*i]/255;input[plane+i]=data[4*i+1]/255;input[2*plane+i]=data[4*i+2]/255}
        const tensor=new ort.Tensor("float32",input,[1,3,size,size]);
        try{
          const results=await session.run({[session.inputNames[0]]:tensor});
          try{
            const output=results[session.outputNames[0]];
            if(!(output?.data instanceof Float32Array))throw new Error("Модель касок вернула неподдерживаемые данные.");
            return closed?[]:decodeHelmetOutput(output.data,output.dims,{width,height,drawWidth,drawHeight,padX,padY});
          }finally{for(const value of Object.values(results))value.dispose()}
        }finally{tensor.dispose()}
      }finally{busy=false;if(closed)await session.release()}
    },
    async release(){if(closed)return;closed=true;if(!busy)await session.release()},
  };
}
