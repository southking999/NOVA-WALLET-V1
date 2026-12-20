import {describe,expect,it,vi} from "vitest";
import {keccak256} from "viem";
import {mnemonicToAccount} from "viem/accounts";
import {EVM_NETWORKS} from "./evm-read";
import {prepareEvmTransfer,broadcastPreparedEvmTransfer,fetchEvmTransactionReceipt} from "./evm-transaction";
const phrase="test test test test test test test test test test test junk",a=mnemonicToAccount(phrase),to="0x000000000000000000000000000000000000dEaD" as const,urls=EVM_NETWORKS["ethereum-mainnet"].rpcUrls;
function fixture(overrides:Record<string,{nonce?:string}>={}){return vi.fn(async(input,init)=>{const body=JSON.parse(String(init?.body)) as {id:number;method:string},o=overrides[String(input)]??{};let result:unknown;
switch(body.method){case"eth_chainId":result="0x1";break;case"eth_getTransactionCount":result=o.nonce??"0x0";break;case"eth_estimateGas":result="0x5208";break;case"eth_maxPriorityFeePerGas":result="0x3b9aca00";break;case"eth_getBlockByNumber":result={baseFeePerGas:"0x3b9aca00"};break;default:throw Error("unexpected "+body.method);}
return new Response(JSON.stringify({jsonrpc:"2.0",id:body.id,result}),{status:200});}) as unknown as typeof fetch;}
describe("EVM transfer preparation and broadcast",()=>{it("prepares a fee ceiling from mainnet quorum",async()=>{const p=await prepareEvmTransfer({draft:{network:"ethereum-mainnet",from:a.address,to,value:1n},fetcher:fixture()});expect(p.nonce).toBe(0);expect(p.gasLimit).toBe(25200n);expect(p.maxFeePerGas).toBe(3000000000n);});
it("rejects pending nonce disagreement",async()=>{const f=fixture({[urls[0]!]:{nonce:"0x0"},[urls[1]!]:{nonce:"0x1"},[urls[2]!]:{nonce:"0x2"}});await expect(prepareEvmTransfer({draft:{network:"ethereum-mainnet",from:a.address,to,value:1n},fetcher:f})).rejects.toThrow("EVM_RPC_NONCE_NO_CONSENSUS");});
it("broadcasts only the exact approved signed transaction",async()=>{const p=await prepareEvmTransfer({draft:{network:"ethereum-mainnet",from:a.address,to,value:1n},fetcher:fixture()});const signed=await a.signTransaction({type:"eip1559",chainId:1,nonce:p.nonce,to:p.to,value:p.value,gas:p.gasLimit,maxFeePerGas:p.maxFeePerGas,maxPriorityFeePerGas:p.maxPriorityFeePerGas});
const f=vi.fn(async(_input,init)=>{const b=JSON.parse(String(init?.body)) as {id:number};return new Response(JSON.stringify({jsonrpc:"2.0",id:b.id,result:keccak256(signed)}),{status:200});}) as unknown as typeof fetch;
const r=await broadcastPreparedEvmTransfer({prepared:p,serializedTransaction:signed,fetcher:f});expect(r.acceptedEndpoints).toBe(3);});

it("exposes the transaction hash when broadcast acceptance is below quorum",async()=>{
 const p=await prepareEvmTransfer({draft:{network:"ethereum-mainnet",from:a.address,to,value:1n},fetcher:fixture()});
 const signed=await a.signTransaction({type:"eip1559",chainId:1,nonce:p.nonce,to:p.to,value:p.value,gas:p.gasLimit,maxFeePerGas:p.maxFeePerGas,maxPriorityFeePerGas:p.maxPriorityFeePerGas});
 const expectedHash=keccak256(signed);
 const fetcher=vi.fn(async(input,init)=>{
  if(String(input)!==urls[0]) return new Response("unavailable",{status:503});
  const body=JSON.parse(String(init?.body)) as {id:number};
  return new Response(JSON.stringify({jsonrpc:"2.0",id:body.id,result:expectedHash}),{status:200});
 }) as unknown as typeof fetch;
 await expect(broadcastPreparedEvmTransfer({prepared:p,serializedTransaction:signed,fetcher}))
  .rejects.toMatchObject({message:"EVM_BROADCAST_QUORUM_NOT_REACHED",transactionHash:expectedHash,acceptedEndpoints:1});
});

it("rejects a receipt with an unknown execution status",async()=>{
 const hash=("0x"+"11".repeat(32)) as `0x${string}`;
 const fetcher=vi.fn(async(_input,init)=>{
  const body=JSON.parse(String(init?.body)) as {id:number;method:string};
  const result=body.method==="eth_getTransactionReceipt"
   ? {transactionHash:hash,blockHash:"0x"+"22".repeat(32),blockNumber:"0x10",status:"0x2",gasUsed:"0x5208"}
   : "0x20";
  return new Response(JSON.stringify({jsonrpc:"2.0",id:body.id,result}),{status:200});
 }) as unknown as typeof fetch;
 await expect(fetchEvmTransactionReceipt({network:"ethereum-mainnet",transactionHash:hash,fetcher}))
  .rejects.toThrow("EVM_RPC_INVALID_RECEIPT_STATUS");
});

});
