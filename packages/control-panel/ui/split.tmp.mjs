import ts from 'typescript';
import fs from 'node:fs';
const file=process.argv[2];
const src=fs.readFileSync(file,'utf8');
const cuts=[[76,'api'],[395,'loading'],[677,'projects-list'],[917,'sections'],[1077,'menus'],[1323,'detail'],[3002,'run-params'],[3822,'workflow'],[4638,'host-run'],[4705,'debug'],[4836,'icon-studio'],[5044,'plugin-manager'],[5744,'header'],[5968,'live-events'],[6187,'run-dock']];
const host=ts.createCompilerHost({});
const orig=host.getSourceFile;
host.getSourceFile=(f,l)=>f===file?ts.createSourceFile(f,src,l,true,ts.ScriptKind.JS):orig(f,l);
const prog=ts.createProgram([file],{allowJs:true,noResolve:true,target:ts.ScriptTarget.ESNext,module:ts.ModuleKind.ESNext},host);
const sf=prog.getSourceFile(file),chk=prog.getTypeChecker();
const segOf=(line)=>{let s='boot';for(const [l,n] of cuts) if(line>=l) s=n;return s;};
const line=(n)=>sf.getLineAndCharacterOfPosition(n.getStart()).line+1;
const decl=new Map();// symbol->{seg,kind}
const top=new Set(sf.statements);
for(const st of sf.statements){
 const seg=segOf(line(st));
 const add=(id,kind)=>{const s=chk.getSymbolAtLocation(id);if(s)decl.set(s,{seg,kind,name:id.text});};
 if(ts.isFunctionDeclaration(st)&&st.name)add(st.name,'fn');
 if(ts.isVariableStatement(st))for(const d of st.declarationList.declarations){const k=(st.declarationList.flags&ts.NodeFlags.Let)?'let':'const';const names=[];(function w(b){if(ts.isIdentifier(b))add(b,k);else b.elements?.forEach(e=>w(e.name??e));})(d.name);}
}
const cross=new Map();const mutated=new Map();
function visit(n,seg){
 if(ts.isIdentifier(n)){const s=chk.getSymbolAtLocation(n);const d=s&&decl.get(s);
  if(d&&d.seg!==seg){const k=seg+'->'+d.seg;cross.set(k,(cross.get(k)||0)+1);
   const p=n.parent;const asg=(ts.isBinaryExpression(p)&&p.left===n&&p.operatorToken.kind>=ts.SyntaxKind.FirstAssignment&&p.operatorToken.kind<=ts.SyntaxKind.LastAssignment)||((ts.isPrefixUnaryExpression(p)||ts.isPostfixUnaryExpression(p))&&(p.operator===ts.SyntaxKind.PlusPlusToken||p.operator===ts.SyntaxKind.MinusMinusToken));
   if(asg&&d.kind!=='fn')mutated.set(d.name,(mutated.get(d.name)||[]).concat(seg+':'+line(n)));}}
 ts.forEachChild(n,c=>visit(c,seg));
}
for(const st of sf.statements){if(ts.isImportDeclaration(st))continue;visit(st,segOf(line(st)));}
console.log([...cross].sort().map(x=>x.join(' ')).join('\n'));
console.log('MUTATED',JSON.stringify([...mutated],null,0));
