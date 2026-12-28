const { spawn } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const delay = ms => new Promise(r=>setTimeout(r,ms));
async function open() {
    const proc=spawn(process.env.BROWSER_EXECUTABLE || 'C:/Users/CCJK/AppData/Local/ms-playwright/chromium_headless_shell-1228/chrome-headless-shell-win64/chrome-headless-shell.exe',[
        '--headless','--no-sandbox','--remote-debugging-port=9233', '--user-data-dir='+path.join(__dirname,'browser-profile'),
        '--window-size=480,800','--hide-scrollbars','--use-angle=swiftshader','about:blank'
    ],{windowsHide:true,stdio:'ignore'});
    let pages;
    for(let i=0;i<40;i++) { try {pages=await(await fetch('http://127.0.0.1:9233/json')).json();break;} catch {await delay(250);} }
    if(!pages) throw new Error('Headless browser did not start');
    const ws=new WebSocket(pages[0].webSocketDebuggerUrl);
    await new Promise((resolve,reject)=>{ws.onopen=resolve;ws.onerror=reject;});
    let id=0; const pending=new Map(),errors=[];
    ws.onmessage=e=>{const msg=JSON.parse(e.data); if(msg.id){const p=pending.get(msg.id);if(p){pending.delete(msg.id);msg.error?p.reject(new Error(JSON.stringify(msg.error))):p.resolve(msg.result);}}
        if(msg.method==='Runtime.exceptionThrown') errors.push(msg.params.exceptionDetails.exception?.description||msg.params.exceptionDetails.text);
        if(msg.method==='Runtime.consoleAPICalled' && msg.params.type==='error') errors.push(msg.params.args.map(a=>a.value||a.description).join(' '));
    };
    const send=(method,params={})=>new Promise((resolve,reject)=>{const n=++id;pending.set(n,{resolve,reject});ws.send(JSON.stringify({id:n,method,params}));});
    await send('Runtime.enable'); await send('Page.enable');
    await send('Emulation.setDeviceMetricsOverride',{width:480,height:800,deviceScaleFactor:1,mobile:true});
    return { send, errors, delay,
        evaluate:async(expression)=>{const r=await send('Runtime.evaluate',{expression,awaitPromise:true,returnByValue:true});if(r.exceptionDetails)throw new Error(r.exceptionDetails.exception?.description||r.exceptionDetails.text);return r.result.value;},
        goto:async(url)=>{await send('Page.navigate',{url});await delay(3000);},
        click:async(x,y)=>{await send('Input.dispatchMouseEvent',{type:'mousePressed',x,y,button:'left',clickCount:1});await send('Input.dispatchMouseEvent',{type:'mouseReleased',x,y,button:'left',clickCount:1});},
        screenshot:async(name)=>{const {data}=await send('Page.captureScreenshot',{format:'png'});fs.writeFileSync(path.join(__dirname,name),Buffer.from(data,'base64'));},
        close:async()=>{await send('Browser.close');proc.kill();}
    };
}
module.exports={open,delay};
