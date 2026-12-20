import {keccak256,parseTransaction,recoverTransactionAddress,type Hex} from "viem";
import {EVM_NETWORKS,type EvmNetworkId} from "./evm-read";
export interface EvmTransferDraft {network:EvmNetworkId;from:`0x${string}`;to:`0x${string}`;value:bigint;data?:Hex}
export interface PreparedEvmTransfer extends EvmTransferDraft {nonce:number;gasLimit:bigint;maxFeePerGas:bigint;maxPriorityFeePerGas:bigint;estimatedMaxFee:bigint;chainId:number;agreeingEndpoints:number;preparedAt:string}
export interface EvmTransactionReceipt {transactionHash:Hex;blockNumber:bigint;blockHash:Hex;status:"success"|"reverted";gasUsed:bigint;confirmations:bigint}
type RpcResponse={jsonrpc?:unknown;id?:unknown;result?:unknown;error?:unknown};
let requestId=200;
async function rpc(url:string,method:string,params:readonly unknown[],fetcher:typeof fetch,timeoutMs:number):Promise<unknown>{
 const id=++requestId,c=new AbortController(),timer=setTimeout(()=>c.abort(),timeoutMs);
 try{const response=await fetcher(url,{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({jsonrpc:"2.0",id,method,params}),signal:c.signal});
 if(!response.ok)throw Error("EVM_RPC_HTTP_ERROR");const p=await response.json() as RpcResponse;
 if(p.jsonrpc!=="2.0"||p.id!==id||p.error)throw Error("EVM_RPC_INVALID_RESPONSE");return p.result;
 }finally{clearTimeout(timer);}
}
function q(v:unknown,code:string):bigint{if(typeof v!=="string"||!/^0x(?:0|[1-9a-fA-F][0-9a-fA-F]*)$/.test(v))throw Error(code);return BigInt(v);}
function consensus(v:bigint[],n:number,code:string):bigint{const m=new Map<string,number>();for(const x of v)m.set(x.toString(),(m.get(x.toString())??0)+1);const w=[...m].sort((a,b)=>b[1]-a[1])[0];if(!w||w[1]<n)throw Error(code);return BigInt(w[0]);}
export async function prepareEvmTransfer({draft,fetcher=fetch,timeoutMs=10000}:{draft:EvmTransferDraft;fetcher?:typeof fetch;timeoutMs?:number}):Promise<PreparedEvmTransfer>{
 const net=EVM_NETWORKS[draft.network];if(!/^0x[0-9a-fA-F]{40}$/.test(draft.from)||!/^0x[0-9a-fA-F]{40}$/.test(draft.to))throw Error("INVALID_EVM_ADDRESS");
 if(draft.value<0n)throw Error("INVALID_EVM_VALUE");if(draft.data&&!/^0x(?:[0-9a-fA-F]{2})*$/.test(draft.data))throw Error("INVALID_EVM_CALLDATA");
 const rows=await Promise.allSettled(net.rpcUrls.map(async url=>{const [chain,nonce,gas,tip,block]=await Promise.all([
 rpc(url,"eth_chainId",[],fetcher,timeoutMs),rpc(url,"eth_getTransactionCount",[draft.from,"pending"],fetcher,timeoutMs),
 rpc(url,"eth_estimateGas",[{from:draft.from,to:draft.to,value:"0x"+draft.value.toString(16),data:draft.data??"0x"}],fetcher,timeoutMs),
 rpc(url,"eth_maxPriorityFeePerGas",[],fetcher,timeoutMs),rpc(url,"eth_getBlockByNumber",["latest",false],fetcher,timeoutMs)]);
 if(q(chain,"EVM_RPC_INVALID_CHAIN_ID")!==BigInt(net.chainId))throw Error("EVM_RPC_CHAIN_MISMATCH");
 if(!block||typeof block!=="object"||!("baseFeePerGas" in block))throw Error("EVM_RPC_EIP1559_UNAVAILABLE");
 return {nonce:q(nonce,"EVM_RPC_INVALID_NONCE"),gas:q(gas,"EVM_RPC_INVALID_GAS"),tip:q(tip,"EVM_RPC_INVALID_TIP"),base:q((block as {baseFeePerGas:unknown}).baseFeePerGas,"EVM_RPC_INVALID_BASE_FEE")};}));
 const ok=rows.flatMap(x=>x.status==="fulfilled"?[x.value]:[]),n=net.minimumAgreement;if(ok.length<n)throw Error("EVM_RPC_QUORUM_UNAVAILABLE");
 const nonce=consensus(ok.map(x=>x.nonce),n,"EVM_RPC_NONCE_NO_CONSENSUS");
 const gas=(ok.reduce((m,x)=>x.gas>m?x.gas:m,0n)*120n+99n)/100n;
 const tip=ok.reduce((m,x)=>x.tip>m?x.tip:m,0n),base=ok.reduce((m,x)=>x.base>m?x.base:m,0n),fee=base*2n+tip;
 if(nonce>BigInt(Number.MAX_SAFE_INTEGER))throw Error("EVM_NONCE_OUT_OF_RANGE");
 return {...draft,nonce:Number(nonce),gasLimit:gas,maxFeePerGas:fee,maxPriorityFeePerGas:tip,estimatedMaxFee:gas*fee,chainId:net.chainId,agreeingEndpoints:ok.length,preparedAt:new Date().toISOString()};
}
export async function broadcastPreparedEvmTransfer({prepared,serializedTransaction,fetcher=fetch,timeoutMs=10000}:{prepared:PreparedEvmTransfer;serializedTransaction:Hex;fetcher?:typeof fetch;timeoutMs?:number}):Promise<{transactionHash:Hex;acceptedEndpoints:number}>{
 const net=EVM_NETWORKS[prepared.network],tx=parseTransaction(serializedTransaction);
 if(tx.type!=="eip1559"||tx.chainId!==net.chainId||tx.nonce!==prepared.nonce||tx.to?.toLowerCase()!==prepared.to.toLowerCase()||tx.value!==prepared.value||(tx.data??"0x")!==(prepared.data??"0x")||tx.gas!==prepared.gasLimit||tx.maxFeePerGas!==prepared.maxFeePerGas||tx.maxPriorityFeePerGas!==prepared.maxPriorityFeePerGas)throw Error("SIGNED_TRANSACTION_DOES_NOT_MATCH_APPROVAL");
 if((await recoverTransactionAddress({serializedTransaction:serializedTransaction as `0x02${string}`})).toLowerCase()!==prepared.from.toLowerCase())throw Error("SIGNED_TRANSACTION_SENDER_MISMATCH");
 const hash=keccak256(serializedTransaction),results=await Promise.allSettled(net.rpcUrls.map(async url=>{const h=await rpc(url,"eth_sendRawTransaction",[serializedTransaction],fetcher,timeoutMs);if(typeof h!=="string"||h.toLowerCase()!==hash.toLowerCase())throw Error("EVM_RPC_BROADCAST_HASH_MISMATCH");return h;}));
 const accepted=results.filter(x=>x.status==="fulfilled").length;if(accepted<net.minimumAgreement){const error=Error("EVM_BROADCAST_QUORUM_NOT_REACHED");Object.assign(error,{transactionHash:hash,acceptedEndpoints:accepted});throw error;}
 return {transactionHash:hash,acceptedEndpoints:accepted};
}
export async function fetchEvmTransactionReceipt({network,transactionHash,fetcher=fetch,timeoutMs=10000}:{network:EvmNetworkId;transactionHash:Hex;fetcher?:typeof fetch;timeoutMs?:number}):Promise<EvmTransactionReceipt|null>{
 if(!/^0x[0-9a-fA-F]{64}$/.test(transactionHash))throw Error("INVALID_TRANSACTION_HASH");const net=EVM_NETWORKS[network];
 const rows=await Promise.allSettled(net.rpcUrls.map(url=>rpc(url,"eth_getTransactionReceipt",[transactionHash],fetcher,timeoutMs)));
 const receipts=rows.flatMap(x=>x.status==="fulfilled"&&x.value&&typeof x.value==="object"?[x.value as Record<string,unknown>]:[]);
 const groups=new Map<string,Record<string,unknown>[]>();for(const r of receipts){if(typeof r.blockHash!=="string"||typeof r.blockNumber!=="string"||typeof r.status!=="string"||typeof r.gasUsed!=="string")continue;const k=[r.blockHash,r.blockNumber,r.status,r.gasUsed].join(":");groups.set(k,[...(groups.get(k)??[]),r]);}
 const win=[...groups.values()].sort((a,b)=>b.length-a.length)[0];if(!win||win.length<net.minimumAgreement)return null;const r=win[0]!;
 const [blockNumber,status,gasUsed]=[q(r.blockNumber,"EVM_RPC_INVALID_RECEIPT"),q(r.status,"EVM_RPC_INVALID_RECEIPT"),q(r.gasUsed,"EVM_RPC_INVALID_RECEIPT")];
 if(status!==0n&&status!==1n)throw Error("EVM_RPC_INVALID_RECEIPT_STATUS");
 const heads=await Promise.allSettled(net.rpcUrls.map(url=>rpc(url,"eth_blockNumber",[],fetcher,timeoutMs))),h=heads.flatMap(x=>x.status==="fulfilled"?[q(x.value,"EVM_RPC_INVALID_HEAD")]:[]);
 if(h.length<net.minimumAgreement)return null;const head=h.reduce((a,b)=>a<b?a:b);if(head<blockNumber)return null;
 return {transactionHash,blockNumber,blockHash:r.blockHash as Hex,status:status===1n?"success":"reverted",gasUsed,confirmations:head-blockNumber+1n};
}
