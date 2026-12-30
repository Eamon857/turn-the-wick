import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { ChronicleSchema, type Chronicle, type ChroniclePatch } from '@codex-table/protocol';
import { library } from '@codex-table/rule-engine';

// 浏览器保存的车队密钥不下发给其他座位，目录只使用定长摘要。
// 单进程权威服串行读写，每次变更都从磁盘重读当前版本并原子替换。
export class ChronicleStore {
  readonly folder:string;
  constructor(folder:string){this.folder=folder;}
  group(secret:string){return createHash('sha256').update('codex-table/crew/'+secret).digest('hex');}
  path(groupId:string){
    if(!/^[a-f0-9]{64}$/.test(groupId))throw new Error('无效的车队编号');
    return join(this.folder,groupId+'.json');
  }
  load(groupId:string):Chronicle{
    const path=this.path(groupId);
    if(!existsSync(path))return {groupId,revision:0,patches:[]};
    const doc=ChronicleSchema.parse(JSON.parse(readFileSync(path,'utf8')));
    if(doc.groupId!==groupId)throw new Error('桌史与车队不匹配');
    return doc;
  }
  save(groupId:string,patch:ChroniclePatch|null){
    const doc=this.load(groupId);
    if(!patch) doc.patches=[];
    else{
      if(patch.type==='STAMP'){
        if(!library.some(c=>c.id===patch.definitionId))throw new Error('这张牌不存在');
        doc.patches=doc.patches.filter(p=>p.type!=='STAMP'||p.definitionId!==patch.definitionId);
      }
      doc.patches=[...doc.patches.slice(-23),patch];
    }
    doc.revision++;
    mkdirSync(this.folder,{recursive:true,mode:0o700});
    const file=this.path(groupId);
    writeFileSync(file+'.new',JSON.stringify(ChronicleSchema.parse(doc)),{mode:0o600});
    renameSync(file+'.new',file);
    return doc;
  }
}
