const fs = require('fs');
const vm = require('vm');

const html = fs.readFileSync('app/src/main/assets/index.html', 'utf8');
const imageStart = html.indexOf("let pendingItemImage='';");
const imageEnd = html.indexOf('function fillSel()', imageStart);
const crudStart = html.indexOf('function updateItemDetails(', imageEnd);
const crudEnd = html.indexOf('function renderItems()', crudStart);
if (imageStart < 0 || imageEnd < 0 || crudStart < 0 || crudEnd < 0) {
  throw new Error('Could not isolate item and image operations');
}
const itemSource = html.slice(imageStart, imageEnd) + html.slice(crudStart, crudEnd);

function boot(options = {}) {
  const initial = {
    active: 'p1',
    ports: [{id:'p1',name:'Основной',items:[{id:'old',name:'Old skin',cat:'Оружие',price:10,qty:1,catalogCode:'old-code',image:'',hist:[]}],snap:[]}],
    goals: [], rem: 0
  };
  const alerts = [];
  let imageStatus = {textContent:'Можно выбрать фото'};
  let imageInput = {value:''};
  const nodes = {itemImageStatus:imageStatus,itemImageFile:imageInput};
  let nextId = 0;
  const context = {
    s: initial,
    nm: {value:'',dataset:{}},
    price: {value:''},
    qty: {value:'1'},
    cat: {value:'Оружие'},
    catalogCount: {textContent:''},
    catalogMatches: {classList:{remove(){}}},
    catalogData: [{code:'code1',name:'AKR Carbon',category:'Оружие'}],
    window: {SO2_CATALOG_DETAILS:{code1:{rarity:'Mythic',collection:'Empire'}}},
    FileReader: class {
      readAsDataURL(file) {
        if(file.throwRead) throw new Error('read');
        if(file.readError){this.onerror();return;}
        this.result=file.dataUrl||'data:image/png;base64,abc';
        this.onload();
      }
    },
    Image: class {
      constructor(){this.naturalWidth=options.width||800;this.naturalHeight=options.height||600;}
      set src(value){if(options.imageError)this.onerror();else this.onload();}
    },
    document: {
      getElementById(id){return nodes[id]||null;},
      createElement(tag){
        if(tag==='canvas')return {
          width:0,height:0,
          getContext(){return options.canvasNull?null:{drawImage(){}};},
          toDataURL(){return options.badEncoding?'data:image/png;base64,abc':'data:image/jpeg;base64,COMPRESSED';}
        };
        return {};
      }
    },
    catalogImageFor: ()=>'data:image/jpeg;base64,CATALOG',
    catalogRarityRu: value=>value==='Mythic'?'Мифическая':value,
    id: ()=> 'new-'+(++nextId),
    snap:()=>{const port=context.p();port.snap.push({date:'2026-01-01T00:00:00.000Z',value:port.items.reduce((a,x)=>a+x.price*x.qty,0)});},
    p:()=>context.s.ports.find(x=>x.id===context.s.active),
    save:()=>{if(!context.saveResult){context.s=JSON.parse(context.persistedState);return false;}context.persistedState=JSON.stringify(context.s);return true;},
    saveResult:true,
    confirmResult:true,
    confirm(){return this.confirmResult;},
    alert: message=>alerts.push(String(message)),
    syncCatalogClear(){},
    Date, Number, Math, String, JSON, Set, console
  };
  context.persistedState=JSON.stringify(initial);
  vm.createContext(context);
  vm.runInContext(itemSource + ';globalThis.api={add,prepareItemImage,updateItemDetails,setItemQuantity,deleteItem,getPendingImage:()=>pendingItemImage};',context);
  return {context,alerts,nodes,initial};
}

let t=boot();
const {context:c,alerts}=t;
const count=()=>c.p().items.length;
c.nm.value='';c.price.value='10';c.qty.value='1';
if(c.api.add()!==false||count()!==1)throw new Error('Blank item name was accepted');
c.nm.value='AKR';c.price.value='-1';
if(c.api.add()!==false||count()!==1)throw new Error('Negative item price was accepted');
c.price.value='10';c.qty.value='1.5';
if(c.api.add()!==false||count()!==1)throw new Error('Fractional quantity was accepted');
c.qty.value='100000';
if(c.api.add()!==false||count()!==1)throw new Error('Quantity above limit was accepted');

const imageFile={type:'image/png',size:1024};
c.api.prepareItemImage({target:{files:[imageFile],value:'photo.png'}});
if(c.api.getPendingImage()!=='data:image/jpeg;base64,COMPRESSED')throw new Error('Valid image was not compressed to JPEG');
if(!t.nodes.itemImageStatus.textContent.includes('Изображение готово'))throw new Error('Image preparation status was not updated');

c.nm.value='AKR Carbon';c.nm.dataset.catalogCode='code1';c.price.value='12.5';c.qty.value='2';c.cat.value='Оружие';
if(c.api.add()!==true)throw new Error('Valid catalog item was not added');
let added=c.p().items.find(x=>x.name==='AKR Carbon');
if(!added||added.catalogCode!=='code1'||added.rar!=='Мифическая'||added.coll!=='Empire'||added.qty!==2||added.price!==12.5||added.image!=='data:image/jpeg;base64,COMPRESSED'||added.hist.length!==1)throw new Error('Catalog item fields, price history or photo were not saved');
if(c.nm.value!==''||c.price.value!==''||c.qty.value!==1||c.api.getPendingImage()!=='')throw new Error('Successful add did not reset the form');

c.nm.value='Manual skin';c.price.value='0';c.qty.value='1';c.cat.value='Другое';
if(!c.api.add())throw new Error('Zero-price manual item should be accepted');
if(!c.p().items.some(x=>x.name==='Manual skin'&&x.image===''))throw new Error('Manual item without a photo was not saved');

const beforeFail=count();
c.nm.value='Keep this input';c.price.value='5';c.qty.value='3';c.saveResult=false;
if(c.api.add()!==false||count()!==beforeFail)throw new Error('Failed storage write did not roll back added item');
if(c.nm.value!=='Keep this input'||c.price.value!=='5'||c.qty.value!=='3')throw new Error('Failed save cleared the item form');
c.saveResult=true;

// Editing preserves the existing item ID and clears the catalog link only when identity fields change.
let editable=c.p().items[0],editableId=editable.id;
if(!c.api.updateItemDetails(editableId,'Renamed skin','Ножи и перчатки','data:image/jpeg;base64,EDITED'))throw new Error('Valid item edit failed');
editable=c.p().items.find(x=>x.id===editableId);
if(editable.name!=='Renamed skin'||editable.cat!=='Ножи и перчатки'||editable.catalogCode!==''||editable.image!=='data:image/jpeg;base64,EDITED')throw new Error('Item edit did not update fields or clear stale catalog link');
if(c.api.updateItemDetails(editableId,'   ','Другое','')!==false)throw new Error('Empty item name was accepted');
if(c.api.setItemQuantity(editableId,'2.5')!==false)throw new Error('Fractional edited quantity was accepted');
if(c.api.setItemQuantity(editableId,'4')!==true||c.p().items.find(x=>x.id===editableId).qty!==4)throw new Error('Valid quantity edit failed');
const beforeDelete=count();
c.confirmResult=false;
if(c.api.deleteItem(editableId)!==false||count()!==beforeDelete)throw new Error('Cancelled deletion removed item');
c.confirmResult=true;
if(c.api.deleteItem(editableId)!==true||count()!==beforeDelete-1)throw new Error('Confirmed deletion failed');

// Image failures must be handled without throwing into the app.
for(const [name,file,opts,expected] of [
 ['wrong MIME',{type:'text/plain',size:10},{},'Выбери файл изображения'],
 ['oversize',{type:'image/png',size:13*1024*1024},{},'Максимум 12 МБ'],
 ['oversized dimensions',{type:'image/png',size:10},{width:10000,height:5000},'Не удалось подготовить фото'],
 ['missing canvas context',{type:'image/png',size:10},{canvasNull:true},'Не удалось подготовить фото'],
 ['image decode',{type:'image/png',size:10},{imageError:true},'Не удалось открыть изображение'],
 ['file read',{type:'image/png',size:10,readError:true},{},'Не удалось прочитать изображение']
]) {
 const test=boot(opts);
 test.context.api.prepareItemImage({target:{files:[file],value:'photo'}});
 if(!test.alerts.some(x=>x.includes(expected)))throw new Error('Image failure not handled: '+name);
}
console.log('Item tests OK: validation, catalog/manual add, photo compression and error handling, failed-save rollback, edit, quantity changes and confirmed/cancelled deletion');
