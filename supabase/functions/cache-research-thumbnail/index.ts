import { createClient } from 'npm:@supabase/supabase-js@2'
import { decode as bildLesen } from 'https://deno.land/x/imagescript@1.2.17/mod.ts'

// Thumbnails des Research-ARCHIVS: dauerhaft sichern und spaeter aufraeumen.
//
// Warum: Instagrams Bildadressen sind befristet -- am 09.10.2026 gemessen,
// gueltig fuer rund VIER Tage. Danach bleibt die Kachel leer. Ein Archiv,
// dessen Bilder nach vier Tagen verschwinden, ist kein Archiv.
//
// WICHTIG: Betrifft ausschliesslich das Archiv. Concepts, Collections und
// Production haben ihren eigenen Speicherbereich und werden hier nie
// angefasst.
//
// Betriebsarten:
// - Standard (item_id): EIN Eintrag, vom Kunden abgeschickt und nicht
//   abgewartet. Aufrufer muss Mitglied des Workspace sein.
// - "backfill": Altbestaende nachholen.
// - "prune": aufraeumen. Loescht NUR das Bild, nie den Eintrag -- und nie
//   eines, das in einer Collection gelandet ist.
//
// Wer darf backfill/prune ausloesen? Entweder ein angemeldeter
// Plattform-Admin, ODER der taegliche Zeitplan. Der hat keinen Benutzer,
// deshalb weist er sich mit einem eigenen Geheimnis aus (Kopfzeile
// x-system-token, abgelegt im Tresor als research_prune_token). Das
// Geheimnis erlaubt ausschliesslich diese Aufgabe -- bewusst NICHT der
// Generalschluessel, mit dem man alles duerfte.

const cors = {
  'access-control-allow-origin': '*',
  'access-control-allow-headers': 'authorization, x-client-info, apikey, content-type, x-system-token',
  'access-control-allow-methods': 'POST, OPTIONS',
  'content-type': 'application/json'
}
const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!
const publishable = Deno.env.get('SUPABASE_ANON_KEY') || (()=>{try{return JSON.parse(Deno.env.get('SUPABASE_PUBLISHABLE_KEYS')||'{}').default||''}catch{return''}})()
const secret = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || (()=>{try{return JSON.parse(Deno.env.get('SUPABASE_SECRET_KEYS')||'{}').default||''}catch{return''}})()
const json=(data:unknown,status=200)=>new Response(JSON.stringify(data),{status,headers:cors})
const BUCKET='client-os-research-thumbnails'
const ALLOWED_MIME=['image/jpeg','image/png','image/webp']
// Nach so vielen Tagen wird das Bild eines nur durchgescrollten Reels
// entfernt. Von Emre am 09.10.2026 auf ein halbes Jahr festgelegt.
const AUFBEWAHRUNG_TAGE=180
// Die Kachel im Archiv ist rund 345 Punkte breit. 540 Pixel reichen auch
// auf feinen Bildschirmen und sparen gegenueber Instagrams Originalgroesse
// deutlich.
const ZIEL_BREITE=540
const JPEG_GUETE=72

const pfadVon=(id:string,ext:string)=>`${id.replace(/[^a-zA-Z0-9._-]/g,'_')}.${ext}`
const pfadAusUrl=(url:string)=>{const i=url.indexOf(`/${BUCKET}/`);return i<0?null:url.slice(i+BUCKET.length+2)}

// Verkleinert auf Kachelgroesse und gibt JPEG zurueck. Scheitert das Lesen
// (ungewoehnliches Format, beschaedigt), wird das Original unveraendert
// abgelegt -- lieber ein grosses Bild als gar keines.
async function verkleinern(bytes:Uint8Array, contentType:string){
  try{
    const bild:any = await bildLesen(bytes)
    if(!bild || typeof bild.width!=='number') return {bytes,contentType,verkleinert:false}
    if(bild.width>ZIEL_BREITE){
      const hoehe=Math.max(1,Math.round(bild.height*(ZIEL_BREITE/bild.width)))
      bild.resize(ZIEL_BREITE,hoehe)
    }
    const raus=await bild.encodeJPEG(JPEG_GUETE)
    return {bytes:new Uint8Array(raus),contentType:'image/jpeg',verkleinert:true}
  }catch(e){
    console.error(`[cache-research-thumbnail] Verkleinern fehlgeschlagen, Original wird abgelegt: ${e instanceof Error?e.message:String(e)}`)
    return {bytes,contentType,verkleinert:false}
  }
}

async function cacheOne(admin:any, itemId:string, sourceUrl:string){
  const sourceRes=await fetch(sourceUrl)
  if(!sourceRes.ok) throw new Error(`Source thumbnail fetch failed (${sourceRes.status})`)
  const roherTyp=(sourceRes.headers.get('content-type')||'image/jpeg').split(';')[0].trim()
  const rohBytes=new Uint8Array(await sourceRes.arrayBuffer())
  if(rohBytes.byteLength===0) throw new Error('Source thumbnail was empty')

  const {bytes,contentType,verkleinert}=await verkleinern(rohBytes,roherTyp)
  const ext = contentType==='image/png' ? 'png' : contentType==='image/webp' ? 'webp' : 'jpg'
  console.log(`[cache-research-thumbnail] ${itemId}: ${rohBytes.byteLength} -> ${bytes.byteLength} Bytes${verkleinert?'':' (unveraendert)'}`)

  const path=pfadVon(itemId,ext)
  const {error:upErr}=await admin.storage.from(BUCKET).upload(path,bytes,{
    contentType: ALLOWED_MIME.includes(contentType) ? contentType : 'image/jpeg',
    upsert:true
  })
  if(upErr) throw new Error(upErr.message)

  const {data:pub}=admin.storage.from(BUCKET).getPublicUrl(path)
  const cachedUrl=pub.publicUrl

  const {error:updateErr}=await admin.schema('client_os').from('research_feed_items').update({thumbnail_url:cachedUrl}).eq('id',itemId)
  if(updateErr) throw new Error(updateErr.message)

  return cachedUrl
}

Deno.serve(async req=>{
  if(req.method==='OPTIONS') return new Response('ok',{headers:cors})
  try{
    if(!publishable||!secret) return json({error:'Supabase function keys unavailable'},500)
    const admin=createClient(SUPABASE_URL,secret)
    const body=await req.json().catch(()=>({}))

    // Weist sich der Zeitplan aus? Dann ohne Benutzer weiter -- aber nur
    // fuer die Wartungsarten, nie fuer einzelne Eintraege.
    //
    // Der Tresor selbst ist ueber die Datenschnittstelle absichtlich nicht
    // lesbar -- ein direkter Zugriff kam am 09.10.2026 leer zurueck und die
    // Funktion wies den Zeitplan ab. Deshalb fragt sie jetzt die Auskunft
    // client_os.research_prune_token_gueltig, die nur beantwortet, OB das
    // Vorgezeigte stimmt. Das Geheimnis verlaesst die Datenbank nie.
    let alsSystem=false
    const systemToken=req.headers.get('x-system-token')
    if(systemToken){
      const {data:stimmt,error:pruefErr}=await admin.schema('client_os').rpc('research_prune_token_gueltig',{kandidat:systemToken})
      if(pruefErr) return json({error:`Token check failed: ${pruefErr.message}`},500)
      if(stimmt===true) alsSystem=true
      else return json({error:'Invalid system token.'},401)
    }

    let userId:string|null=null
    if(!alsSystem){
      const auth=req.headers.get('authorization')||''
      if(!auth.startsWith('Bearer ')) return json({error:'Unauthorized'},401)
      const token=auth.replace(/^Bearer\s+/i,'')
      const {data:userData,error:userErr}=await admin.auth.getUser(token)
      if(userErr||!userData.user) return json({error:'Invalid session.'},401)
      userId=userData.user.id
    }

    const darfWarten=async()=>{
      if(alsSystem) return true
      const {data}=await admin.schema('client_os').from('platform_admins').select('user_id').eq('user_id',userId).maybeSingle()
      return !!data
    }

    if(body.mode==='prune'){
      if(!await darfWarten()) return json({error:'Only a ReelForge platform admin or the scheduled job can prune.'},403)
      const anwenden=body.apply===true
      const tage=Math.max(1,Number(body.days)||AUFBEWAHRUNG_TAGE)
      const grenze=new Date(Date.now()-tage*86400000).toISOString()
      const limit=Math.min(Number(body.limit)||200,500)

      const {data:rows,error:selErr}=await admin.schema('client_os').from('research_feed_items')
        .select('id, workspace_id, source_url, thumbnail_url, synced_at')
        .lt('synced_at',grenze)
        .ilike('thumbnail_url',`%/${BUCKET}/%`)
        .order('synced_at',{ascending:true})
        .limit(limit)
      if(selErr) throw new Error(selErr.message)

      const kandidaten:{id:string,path:string}[]=[]
      let verschont=0
      for(const row of rows??[]){
        const {data:benutzt}=await admin.schema('client_os').from('concepts')
          .select('id').eq('workspace_id',row.workspace_id).eq('source_url',row.source_url).limit(1).maybeSingle()
        if(benutzt){verschont++;continue}
        const path=pfadAusUrl(String(row.thumbnail_url))
        if(path) kandidaten.push({id:row.id,path})
      }

      if(!anwenden){
        return json({ok:true,mode:'prune',probelauf:true,tage,geprueft:(rows??[]).length,wuerde_entfernen:kandidaten.length,verschont,beispiele:kandidaten.slice(0,10)})
      }

      let entfernt=0
      for(const k of kandidaten){
        const {error:delErr}=await admin.storage.from(BUCKET).remove([k.path])
        if(delErr){console.error(`[prune] ${k.id}: ${delErr.message}`);continue}
        await admin.schema('client_os').from('research_feed_items').update({thumbnail_url:null}).eq('id',k.id)
        entfernt++
      }
      console.log(`[prune] ${entfernt} Bilder entfernt, ${verschont} verschont (aelter als ${tage} Tage).`)
      return json({ok:true,mode:'prune',probelauf:false,tage,geprueft:(rows??[]).length,entfernt,verschont})
    }

    if(body.mode==='backfill'){
      if(!await darfWarten()) return json({error:'Only a ReelForge platform admin or the scheduled job can run the backfill.'},403)

      // Mehr als rund zehn Bilder pro Aufruf schafft die Funktion nicht --
      // danach bricht sie mit WORKER_RESOURCE_LIMIT ab (29.11.2026 gemessen).
      const limit=Math.min(Number(body.limit)||8,300)
      // Abgelaufene Instagram-Adressen werden uebersprungen: Instagram gibt
      // sie nicht mehr her (403), und sie stuenden sonst bei jedem Lauf vorn
      // und blockierten die rettbaren (29.11.2026). Das Ablaufdatum steht
      // in der Adresse (oe=, Sekunden als Hexzahl); ohne Angabe gilt sie
      // als gueltig.
      const abgelaufen=(url:string)=>{const m=/[?&]oe=([0-9a-fA-F]+)/.exec(url);return !!m && parseInt(m[1],16)*1000<Date.now()}
      const {data:alle,error:selErr}=await admin.schema('client_os').from('research_feed_items')
        .select('id, thumbnail_url')
        .not('thumbnail_url','is',null)
        .not('thumbnail_url','ilike',`%/${BUCKET}/%`)
        // Nach Fundzeit, nicht nach seq: seq zaehlt je Konto, ein neues
        // Konto stuende sonst hinter tausend abgelaufenen alten Eintraegen.
        .order('synced_at',{ascending:false})
        .limit(1000)
      if(selErr) throw new Error(selErr.message)
      const rows=(alle??[]).filter((r:any)=>!abgelaufen(String(r.thumbnail_url))).slice(0,limit)

      let succeeded=0, failed=0
      const failures:{item_id:string,reason:string}[]=[]
      for(const row of rows??[]){
        try{
          await cacheOne(admin,row.id,row.thumbnail_url)
          succeeded++
        }catch(e){
          failed++
          const reason=e instanceof Error?e.message:String(e)
          failures.push({item_id:row.id,reason})
          console.error(`[cache-research-thumbnail backfill] item ${row.id} failed: ${reason}`)
        }
      }
      const scanned=(rows??[]).length
      return json({ok:true,mode:'backfill',scanned,succeeded,failed,failures:failures.slice(0,25),more:scanned===limit})
    }

    if(alsSystem) return json({error:'The scheduled job may only run maintenance modes.'},403)

    const itemId=String(body.item_id||'').trim()
    if(!itemId) return json({error:'item_id is required'},400)

    const {data:itemRow}=await admin.schema('client_os').from('research_feed_items').select('workspace_id, thumbnail_url').eq('id',itemId).maybeSingle()
    if(!itemRow) return json({error:'Archive item not found.'},404)
    if(!itemRow.thumbnail_url) return json({error:'This item has no thumbnail to cache.'},400)
    if(String(itemRow.thumbnail_url).includes(`/${BUCKET}/`)) return json({ok:true,thumbnail_url:itemRow.thumbnail_url,already:true})

    const {data:membership}=await admin.schema('client_os').from('workspace_members').select('id').eq('workspace_id',itemRow.workspace_id).eq('user_id',userId).maybeSingle()
    if(!membership) return json({error:'Not a member of the workspace this item belongs to.'},403)

    try{
      const cachedUrl=await cacheOne(admin,itemId,itemRow.thumbnail_url)
      return json({ok:true,thumbnail_url:cachedUrl})
    }catch(e){
      const reason=e instanceof Error?e.message:String(e)
      console.error(`[cache-research-thumbnail] item ${itemId} failed: ${reason}`)
      return json({error:reason},502)
    }
  }catch(e){
    return json({error:e instanceof Error?e.message:String(e)},500)
  }
})
