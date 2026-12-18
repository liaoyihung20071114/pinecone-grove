importScripts('engine.js');
onmessage=event=>{try{postMessage({ok:true,result:CatEngine.solve(event.data,{limit:50,timeout:10000,maxNodes:2000000})});}catch(error){postMessage({ok:false,error:error.message});}};
