global.fetch=async (url,opts)=>{
 if(!url.endsWith('/api/1/upload')||opts.headers['X-API-Key']!=='fake-personal')throw Error('wrong mode')
 if(opts.body.get('source').name==='reject.png')return Response.json({error:{message:'Invalid API key.'}},{status:400})
 return Response.json({image:{url_viewer:'https://fotovssylku.ru/i/demo',url:'https://fs.oblakoteka.ru/demo.png',delete_url:'hidden-delete',width:1,height:1}})
}
