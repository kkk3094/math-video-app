<script>
setTimeout(async()=>{try{
  const n=8000*3,d=new DataView(new ArrayBuffer(44+n*2)),w=(o,s)=>[...s].forEach((c,i)=>d.setUint8(o+i,c.charCodeAt(0)));
  w(0,'RIFF');d.setUint32(4,36+n*2,true);w(8,'WAVEfmt ');d.setUint32(16,16,true);d.setUint16(20,1,true);d.setUint16(22,1,true);d.setUint32(24,8000,true);d.setUint32(28,16000,true);d.setUint16(32,2,true);d.setUint16(34,16,true);w(36,'data');d.setUint32(40,n*2,true);
  for(let i=0;i<n;i++)d.setInt16(44+i*2,Math.sin(i/3)*12000,true);
  P={id:'ci',name:'ci',logo:null,wm:18,videos:[]};projects.push(P);const v=newVideo('selftest');P.videos.push(v);openVideo(v);
  await addClip(new Blob([d],{type:'audio/wav'}),'tone',0);
  const at=Date.now();await nativeVideo();console.log('SELFTEST '+total().toFixed(2)+'s took '+(Date.now()-at)/1000+'s: '+$('#out').textContent);
}catch(e){console.log('SELFTEST FAIL '+e)}},3000);
</script>
