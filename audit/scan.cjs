const base=process.cwd()+'/Website/node_modules/';
const {ESLint}=require(base+'eslint');
const parser=require(base+'@typescript-eslint/parser/dist/index.js');
const globals=require(base+'globals');
(async()=>{
const lint=new ESLint({overrideConfigFile:true,overrideConfig:[{files:['**/*.{js,jsx,ts,tsx}'],languageOptions:{parser,parserOptions:{ecmaFeatures:{jsx:true}},globals:{...globals.browser,...globals.node}},rules:{'no-undef':'error','no-dupe-keys':'error','no-unreachable':'error'}}]});
for (const f of await lint.lintFiles(['src','backend/src'])) for(const m of f.messages)console.log(f.filePath.split('/saloon/')[1],m.line,m.message)
})()
