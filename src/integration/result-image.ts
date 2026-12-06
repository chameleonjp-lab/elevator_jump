import type { T } from "../ui/template";

type Screen = "attempt" | "summary";
type Card = {title: string; mode: string; headline: string; facts: string[]; notes: string[]};
type CardEntry = {key: string; sheet: HTMLElement; serial: number; status: "pending" | "ready" | "failed";
  file?: File; url?: string};
const canonical = "https://chameleonjp-lab.github.io/elevator_jump/";
const labels: Record<string, [string,string,string,string]> = {
  ja:["保存した画像をXの投稿画面で添付してください。","Xの投稿画面を開く","結果画像を準備中です。","画像を作れませんでした。本文とURLは共有できます。"],
  en:["Save the image, then attach it in X.","Open X composer","Preparing the result image.","Could not create the image. You can still share text and the link."],
  de:["Bild speichern und in X anhängen.","X-Beitrag öffnen","Ergebnisbild wird erstellt.","Bild nicht verfügbar. Text und Link bleiben verfügbar."],
  es:["Guarda la imagen y adjúntala en X.","Abrir publicación en X","Preparando la imagen.","No se pudo crear la imagen. Puedes compartir el texto y el enlace."],
  fr:["Enregistrez l’image et joignez-la dans X.","Ouvrir la publication sur X","Préparation de l’image.","Image indisponible. Le texte et le lien restent partageables."],
  id:["Simpan gambar lalu lampirkan di X.","Buka kiriman X","Menyiapkan gambar.","Gambar gagal dibuat. Teks dan tautan masih dapat dibagikan."],
  it:["Salva l’immagine e allegala su X.","Apri la pubblicazione su X","Preparazione dell’immagine.","Immagine non disponibile. Puoi condividere testo e link."],
  ko:["이미지를 저장한 뒤 X 게시물에 첨부하세요.","X 게시 화면 열기","결과 이미지 준비 중입니다.","이미지를 만들지 못했습니다. 텍스트와 링크는 공유할 수 있습니다."],
  "pt-BR":["Salve a imagem e anexe no X.","Abrir publicação no X","Preparando a imagem.","Não foi possível criar a imagem; texto e link continuam disponíveis."],
  ru:["Сохраните изображение и прикрепите в X.","Открыть редактор X","Изображение готовится.","Изображение недоступно. Текст и ссылку можно отправить."],
  th:["บันทึกภาพแล้วแนบใน X","เปิดหน้าโพสต์ X","กำลังเตรียมภาพ","ไม่สามารถสร้างภาพได้ แต่ยังแชร์ข้อความและลิงก์ได้"],
  tr:["Görseli kaydedip X gönderisine ekle.","X gönderi ekranını aç","Sonuç görseli hazırlanıyor.","Görsel hazırlanamadı. Metin ve bağlantı paylaşılabilir."],
  vi:["Lưu ảnh rồi đính kèm trong X.","Mở trình soạn X","Đang chuẩn bị ảnh.","Không tạo được ảnh. Vẫn có thể chia sẻ văn bản và liên kết."],
  "zh-Hans":["请先保存图片，再添加到 X 帖子。","打开 X 发帖页面","正在准备结果图片。","无法生成图片，仍可分享文字和链接。"],
  "zh-Hant":["請先儲存圖片，再加到 X 貼文。","開啟 X 發文頁面","正在準備結果圖片。","無法產生圖片，仍可分享文字和連結。"],
};
const clean = (node: Element | null | undefined) => {
  if(!node)return "";
  if(!node.querySelector('[aria-hidden="true"]')) return node.textContent?.replace(/\s+/g," ").trim() ?? "";
  const copy=node.cloneNode(true) as Element;
  for(const hidden of copy.querySelectorAll('[aria-hidden="true"]'))hidden.remove();
  return copy.textContent?.replace(/\s+/g," ").trim() ?? "";
};
function snapshot(sheet: HTMLElement, screen: Screen, t: T, mode: string): Card {
  const facts = [...sheet.querySelectorAll(".stats .fact")].map(cell=>[clean(cell.querySelector("small,span")),clean(cell.querySelector("strong"))].filter(Boolean).join(" · ")).filter(Boolean);
  const notes = [...sheet.querySelectorAll(".result-notes")].flatMap(list =>
    [...list.querySelectorAll("dt")].map(dt=>[clean(dt), clean(dt.nextElementSibling)].filter(Boolean).join(" — ")));
  if(screen==="summary") {
    const breakdown = sheet.querySelector("div.note");
    if(breakdown) notes.push(clean(breakdown));
  }
  for(const status of sheet.querySelectorAll(":scope > strong"))notes.push(clean(status));
  const injury=sheet.querySelector(".injury > div");
  if(injury)notes.push([...injury.children].map(clean).filter(Boolean).join(" · "));
  return { title:t("title"),mode:[screen==="attempt"?t(mode):"",clean(sheet.querySelector(".kicker"))].filter(Boolean).join(" · "),
    headline:[clean(sheet.querySelector("h1")), [...sheet.querySelectorAll(".trial-title > *")].map(clean).filter(Boolean).join(" · ")].filter(Boolean).join(" · "),facts,notes };
}
function picture(card: Card, view: HTMLCanvasElement, locale: string) {
  const c=document.createElement("canvas"), context=c.getContext("2d"); if(!context) return null;
  const ctx=context;
  if (!view.width || !view.height) return null;
  // Copy the displayed WebGL frame synchronously, in the same draw call.
  // The capture is never substituted with a thumbnail or synthetic scene.
  const photo=document.createElement("canvas");
  photo.width=784;photo.height=368;
  const p=photo.getContext("2d",{willReadFrequently:true}); if(!p) return null;
  const scale=Math.min(photo.width/view.width,photo.height/view.height);
  p.drawImage(view,(photo.width-view.width*scale)/2,(photo.height-view.height*scale)/2,view.width*scale,view.height*scale);
  const pixels=p.getImageData(0,0,photo.width,photo.height).data;
  let min=255,max=0,lit=0;
  for (let i=0;i<pixels.length;i+=36) if(pixels[i+3]) {
    const v=(pixels[i]+pixels[i+1]+pixels[i+2])/3; min=Math.min(min,v);max=Math.max(max,v); if(v>4)lit++;
  }
  if(lit<25 || max-min<5) return null;
  const rows:{x:number,y:number;size:number;weight:number;ink:string;text:string}[]=[];
  const font=(size:number,weight:number)=>`${weight} ${size}px system-ui, -apple-system, "Noto Sans CJK JP", sans-serif`;
  let y=88, shotTop=0;
  const pieces=typeof Intl.Segmenter==="function" ? new Intl.Segmenter(locale,{granularity:"grapheme"}) : null;
  const add=(text:string,size:number,weight:number,ink:string)=>{
    if(!text)return;
    ctx.font=font(size,weight);
    const line=(text:string)=>{if(text)rows.push({x:68,y,size,weight,ink,text});y+=Math.ceil(size*1.43)};
    let s="";
    const glyphs=pieces?[...pieces.segment(text)].map(x=>x.segment):Array.from(text);
    for(const g of glyphs){if(s&&ctx.measureText(s+g).width>784){line(s.trimEnd());s=g.trimStart();}else s+=g;}
    if(s)line(s);
  };
  add(card.title,49,850,"#eff7e6");
  add(card.mode,27,650,"#c1d2ca");
  y+=13;add(card.headline,51,850,"#daf583");y+=29;shotTop=y;y+=photo.height+36;
  for(const fact of card.facts)add(fact,31,680,"#eff7e6");
  y+=12;for(const note of card.notes)add(note,24,550,"#c1d2ca");
  c.width=920;c.height=y+56;
  ctx.fillStyle="#111b1b";ctx.fillRect(0,0,c.width,c.height);
  ctx.fillStyle="#daf583";ctx.fillRect(68,52,64,6);
  ctx.fillStyle="#202e2e";ctx.fillRect(68,shotTop,photo.width,photo.height);
  ctx.drawImage(photo,68,shotTop);
  ctx.textBaseline="top";
  for(const row of rows){ctx.font=font(row.size,row.weight);ctx.fillStyle=row.ink;ctx.fillText(row.text,row.x,row.y);}
  return c;
}
export function createResultImageShare() {
  let entry:CardEntry|undefined, serial=0, busy=false;
  let panel:HTMLDialogElement|undefined, refresh: (()=>void)|undefined;
  const clear = () => {
    serial++;busy=false;
    if(entry?.url)URL.revokeObjectURL(entry.url);
    entry=undefined;refresh=undefined;
    if(panel){panel.close();panel.remove();panel=undefined;}
  };
  const capture=(screen:Screen, sheet:HTMLElement, view:HTMLCanvasElement, t:T, mode:string)=>{
    const locale=document.documentElement.lang||"ja";
    const card=snapshot(sheet,screen,t,mode);
    if(!card.headline)return;
    const key=JSON.stringify([screen,locale,card]);
    if(entry?.key===key && entry.sheet===sheet)return;
    clear();
    const state:CardEntry={key,sheet,serial,status:"pending"};
    entry=state;
    const notify=()=> {
      sheet.querySelector("#postToX")?.setAttribute("data-image-share-state",state.status);
      refresh?.();
    };
    notify();
    try {
      const painted=picture(card,view,locale);
      if(!painted){entry=undefined;return;} // wait for a real rendered frame
      painted.toBlob(blob=>{
        if(entry!==state || state.serial!==serial)return;
        if(!blob){state.status="failed";notify();return;}
        try{
          state.file=new File([blob],"elevator-jump-result.png",{type:"image/png"});
          state.url=URL.createObjectURL(blob);
          state.status="ready";
        }catch{state.status="failed";}
        notify();
      },"image/png");
    }catch{state.status="failed";notify();}
  };
  const activate=(t:T, textWithURL:string, sheet:HTMLElement)=>{
    if(busy)return;
    const state=entry?.sheet===sheet?entry:undefined;
    const locale=document.documentElement.lang||"ja";
    const lang=labels[locale]??labels.en;
    const text=textWithURL.endsWith("\n"+canonical)?textWithURL.slice(0,-canonical.length-1):textWithURL;
    const intent=new URL("https://x.com/intent/tweet");intent.searchParams.set("text",textWithURL);
    const open=(saveNow:boolean)=>{
      if(panel){panel.close();panel.remove();}
      panel=document.createElement("dialog");
      panel.className="result-image-dialog";
      const message=document.createElement("p");
      message.setAttribute("role","status");
      const link=document.createElement("a");link.className="button";
      link.download="elevator-jump-result.png";link.textContent=t("saveImage");
      refresh=()=> {
        message.textContent=state?.status==="ready"?lang[0]:state?.status==="failed"?lang[3]:lang[2];
        link.hidden=!state?.url;
        if(state?.url)link.href=state.url;
      };
      refresh();
      const x=document.createElement("a");x.className="button";x.href=intent.href;x.target="_blank";x.rel="noopener noreferrer";x.textContent=lang[1];panel.append(x);
      const close=document.createElement("button"); close.type="button";close.textContent=t("back");
      close.onclick=()=>{panel?.close();panel?.remove();panel=undefined;refresh=undefined;};
      const ownPanel=panel;
      panel.addEventListener("close",()=>{ownPanel.remove();if(panel===ownPanel){panel=undefined;refresh=undefined;}},{once:true});
      panel.replaceChildren(message,link,x,close);document.body.append(panel);panel.showModal();
      if(saveNow&&state?.url)link.click();
      if(saveNow) window.open(intent.href,"_blank","noopener,noreferrer");
    };
    if(!state?.file){open(false);return;}
    const payload={files:[state.file],text,url:canonical};
    let supported=false;
    try{supported=typeof navigator.share==="function"&&navigator.canShare?.(payload)===true;}catch{}
    if(!supported){open(true);return;}
    busy=true;
    const complete=(error?:DOMException)=>{
      if(entry!==state)return;
      busy=false;
      if(error&&error.name!=="AbortError")open(false);
    };
    try {Promise.resolve(navigator.share(payload)).then(()=>complete(),complete);}
    catch(error){complete(error as DOMException);}
  };
  return {capture,activate,clear};
}
