export const effects = {
  noise: {name:"Redução de ruído", icon:"noise", summary:"Atenua ruído de fundo contínuo", params:[
    ["amount","Intensidade",0,100,1,"%"]
  ]},
  gate: {name:"Porta de ruído", icon:"limit", summary:"Atenua sons nas pausas da fala", params:[
    ["threshold","Limiar de abertura",-70,-15,1,"dBFS"], ["depth","Atenuação",0,80,1,"dB"],
    ["hold","Sustentação",40,500,5,"ms"], ["release","Fechamento",20,500,5,"ms"]
  ]},
  compressor: {name:"Compressor", icon:"wave", summary:"Controla as variações de volume", params:[
    ["threshold","Limiar",-60,0,1,"dB"], ["ratio","Proporção",1,16,.5,":1"],
    ["attack","Ataque",1,100,1,"ms"], ["release","Retorno",20,1000,5,"ms"]
  ]},
  gain: {name:"Ganho de saída", icon:"gain", summary:"Ajusta o volume após os filtros", params:[
    ["gain","Ganho",-24,24,.5,"dB"]
  ]},
  limit: {name:"Limitador", icon:"limit", summary:"Protege a saída contra picos", params:[
    ["ceiling","Teto",-20,0,.1,"dB"], ["release","Retorno",10,500,5,"ms"]
  ]}
};

export function gateSettings(enabled = false, threshold = -42, depth = 32) {
  return {id:"gate", enabled, values:{threshold, depth, hold:140, release:90}};
}

export function withGate(settings) {
  const copy = structuredClone(settings);
  if (!copy.some(filter => filter.id === "gate")) {
    const compressor = copy.findIndex(filter => filter.id === "compressor");
    copy.splice(compressor < 0 ? copy.length : compressor, 0, gateSettings());
  }
  return copy;
}

function chain(amount, threshold, ratio, gain, bypass = false) {
  return [
    {id:"noise", enabled:!bypass && amount > 0, values:{amount}},
    gateSettings(!bypass, amount > 50 ? -36 : -44, amount > 50 ? 55 : 32),
    {id:"compressor", enabled:!bypass, values:{threshold, ratio, attack:10, release:160}},
    {id:"gain", enabled:!bypass, values:{gain}},
    {id:"limit", enabled:!bypass, values:{ceiling:-1, release:80}}
  ];
}

export const builtins = [
  {id:"natural", name:"Voz natural", settings:chain(25,-16,2,0)},
  {id:"noisy", name:"Voz em ambiente ruidoso", settings:chain(72,-19,2.5,2)},
  {id:"even", name:"Voz com volume mais uniforme", settings:chain(30,-25,4,4)},
  {id:"raw", name:"Sem filtros", settings:chain(25,-16,2,0,true)}
];
