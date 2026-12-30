import React, { useMemo, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { createPublicClient, createWalletClient, custom, http, parseEther, formatEther, isAddress, type Address } from 'viem'
import { buildCreateLaunch, buildALCSegmentedV3ExactInput, segmentedBondingCurveV3Abi, ammoraDeployments } from '@ammora-protocol/sdk'
import './style.css'

const CHAIN_ID = 91342
const RPC = 'https://sepolia-rpc.giwa.io'
const EXPLORER = 'https://sepolia-explorer.giwa.io'
const deployment: any = (ammoraDeployments as any)['91342']
const FACTORY: Address = deployment.contracts.launch.factory
const REGISTRY: Address = deployment.contracts.launch.configRegistry
const OWNER_FEE_BPS = 150 // 1.5% target partner/owner fee, set in the registered Config

const chain = { id: CHAIN_ID, name: 'GIWA Sepolia', nativeCurrency: { name: 'Ether', symbol: 'ETH', decimals: 18 }, rpcUrls: { default: { http: [RPC] } }, blockExplorers: { default: { name: 'GIWA Explorer', url: EXPLORER } } } as const
const pub = createPublicClient({ chain, transport: http(RPC) })

declare global { interface Window { ethereum?: any } }

type Preview = { title: string; to: string; value: string; data: string; note: string }

function App() {
  const [account, setAccount] = useState<Address | ''>('')
  const [status, setStatus] = useState('Connect wallet on GIWA Sepolia (chain 91342). Testnet only.')
  const [name, setName] = useState('Raizer Token')
  const [symbol, setSymbol] = useState('RAIZER')
  const [metadata, setMetadata] = useState('')
  const [configId, setConfigId] = useState('1')
  const [curve, setCurve] = useState('')
  const [side, setSide] = useState<'buy' | 'sell'>('buy')
  const [amount, setAmount] = useState('0.001')
  const [slippage, setSlippage] = useState('1')
  const [preview, setPreview] = useState<Preview | null>(null)
  const [quote, setQuote] = useState('')
  const [grad, setGrad] = useState('')
  const [busy, setBusy] = useState(false)

  const wallet = useMemo(() => window.ethereum ? createWalletClient({ chain, transport: custom(window.ethereum) }) : null, [])

  async function connect() {
    if (!window.ethereum) { setStatus('No injected wallet found. Install MetaMask / Binance Wallet.'); return }
    try {
      const [addr] = await window.ethereum.request({ method: 'eth_requestAccounts' })
      try { await window.ethereum.request({ method: 'wallet_switchEthereumChain', params: [{ chainId: '0x' + CHAIN_ID.toString(16) }] }) }
      catch { await window.ethereum.request({ method: 'wallet_addEthereumChain', params: [{ chainId: '0x' + CHAIN_ID.toString(16), chainName: 'GIWA Sepolia', nativeCurrency: chain.nativeCurrency, rpcUrls: [RPC], blockExplorerUrls: [EXPLORER] }] }) }
      setAccount(addr); setStatus('Connected: ' + addr)
    } catch (e: any) { setStatus('Connect failed: ' + (e?.message || e)) }
  }

  function previewCreate() {
    try {
      const { data } = buildCreateLaunch(name.trim(), symbol.trim().toUpperCase(), metadata.trim(), BigInt(configId || '0'))
      setPreview({ title: 'Create token launch', to: FACTORY, value: '0', data, note: `Config #${configId} on Registry ${REGISTRY}. Owner/partner fee target 1.5% (${OWNER_FEE_BPS} bps) is defined by that registered Config; verify it in the preview before signing. Gas in test ETH.` })
      setStatus('Preview ready — review, then sign.')
    } catch (e: any) { setStatus('Preview failed: ' + (e?.message || e)) }
  }

  async function quoteTrade() {
    if (!isAddress(curve)) { setStatus('Enter a valid bonding-curve address first.'); return }
    setBusy(true)
    try {
      const amountIn = parseEther(amount || '0')
      const baseForQuote = side === 'sell'
      const [result, fee]: any = await pub.readContract({ address: curve as Address, abi: segmentedBondingCurveV3Abi as any, functionName: 'quoteExactInput', args: [amountIn, baseForQuote] })
      const slipBps = BigInt(Math.round(parseFloat(slippage || '1') * 100))
      const minOut = (result.amountOut * (10000n - slipBps)) / 10000n
      const deadline = BigInt(Math.floor(Date.now() / 1000) + 600)
      const built: any = (buildALCSegmentedV3ExactInput as any)(amountIn, minOut, baseForQuote, false, account || '0x0000000000000000000000000000000000000001', deadline)
      const data = built.data || built
      setQuote(`Quote (${side}): in ${formatEther(amountIn)} → out ${formatEther(result.amountOut)} · fee ${formatEther(fee)} · min out (${slippage}% slippage) ${formatEther(minOut)} · leftover ${formatEther(result.amountLeft)}`)
      setPreview({ title: side === 'buy' ? 'Buy on bonding curve' : 'Sell on bonding curve', to: curve, value: '0', data, note: 'Approve the input token to the curve first if your wallet prompts. Review quote + min-out before signing.' })
      await loadGraduation()
    } catch (e: any) { setStatus('Quote failed: ' + (e?.shortMessage || e?.message || e)) }
    setBusy(false)
  }

  async function loadGraduation() {
    if (!isAddress(curve)) return
    try {
      const [st, reserve, threshold, pool, base, quoteTok]: any[] = await Promise.all([
        pub.readContract({ address: curve as Address, abi: segmentedBondingCurveV3Abi as any, functionName: 'status' }),
        pub.readContract({ address: curve as Address, abi: segmentedBondingCurveV3Abi as any, functionName: 'quoteReserve' }),
        pub.readContract({ address: curve as Address, abi: segmentedBondingCurveV3Abi as any, functionName: 'migrationQuoteThreshold' }),
        pub.readContract({ address: curve as Address, abi: segmentedBondingCurveV3Abi as any, functionName: 'canonicalPool' }),
        pub.readContract({ address: curve as Address, abi: segmentedBondingCurveV3Abi as any, functionName: 'baseToken' }),
        pub.readContract({ address: curve as Address, abi: segmentedBondingCurveV3Abi as any, functionName: 'quoteToken' }),
      ])
      const pct = threshold > 0n ? Number((reserve * 10000n) / threshold) / 100 : 0
      const states = ['Inactive', 'Active', 'Ready to migrate', 'Migrated']
      setGrad(`Status: ${states[Number(st)] || st} · Quote reserve ${formatEther(reserve)} / graduation threshold ${formatEther(threshold)} (${pct.toFixed(2)}%) · Token ${base} · Quote ${quoteTok} · Canonical pool ${pool}`)
    } catch (e: any) { setGrad('Graduation read failed: ' + (e?.shortMessage || e?.message || e)) }
  }

  async function sign() {
    if (!preview || !account || !wallet) { setStatus('Connect wallet and build a preview first.'); return }
    setBusy(true)
    try {
      const hash = await wallet.sendTransaction({ account, to: preview.to as Address, value: BigInt(preview.value), data: preview.data as `0x${string}` })
      setStatus(`Sent: ${hash} — ${EXPLORER}/tx/${hash}`)
    } catch (e: any) { setStatus('Signature/tx failed: ' + (e?.shortMessage || e?.message || e)) }
    setBusy(false)
  }

  return (
    <main>
      <header>
        <div><h1>🚀 Raizer Launch</h1><p>Token launchpad on <b>GIWA Sepolia</b> (chain 91342) · Ammora SDK 0.4.4 · bonding curve → graduation</p></div>
        <button onClick={connect}>{account ? account.slice(0, 6) + '…' + account.slice(-4) : 'Connect Wallet'}</button>
      </header>
      <p className="status">{status}</p>

      <section>
        <h2>1 · Create token</h2>
        <label>Token name<input value={name} onChange={e => setName(e.target.value)} /></label>
        <label>Symbol<input value={symbol} onChange={e => setSymbol(e.target.value)} /></label>
        <label>Metadata URI (optional)<input value={metadata} onChange={e => setMetadata(e.target.value)} placeholder="ipfs://… or https://…" /></label>
        <label>Launch Config ID<input value={configId} onChange={e => setConfigId(e.target.value)} inputMode="numeric" /></label>
        <p className="hint">Factory <code>{FACTORY}</code> · Registry <code>{REGISTRY}</code> · Owner fee target <b>1.5%</b> set in the registered Config (partner/creator split). Register your Config once via the Ammora launchpad guide, then reuse its ID for every launch.</p>
        <button onClick={previewCreate}>Preview create transaction</button>
      </section>

      <section>
        <h2>2 · Trade bonding curve</h2>
        <label>Bonding curve address<input value={curve} onChange={e => setCurve(e.target.value.trim())} placeholder="0x…" /></label>
        <div className="row">
          <button className={side === 'buy' ? 'on' : ''} onClick={() => setSide('buy')}>Buy</button>
          <button className={side === 'sell' ? 'on' : ''} onClick={() => setSide('sell')}>Sell</button>
        </div>
        <label>Amount in (18-dec units)<input value={amount} onChange={e => setAmount(e.target.value)} /></label>
        <label>Slippage %<input value={slippage} onChange={e => setSlippage(e.target.value)} /></label>
        <button disabled={busy} onClick={quoteTrade}>Get quote + preview tx</button>
        {quote && <p className="quote">{quote}</p>}
      </section>

      <section>
        <h2>3 · Graduation</h2>
        <button onClick={loadGraduation}>Load graduation status</button>
        {grad && <p className="quote">{grad}</p>}
        <p className="hint">When quote reserve reaches the migration threshold, the curve becomes “Ready to migrate”; a separate migrate() transaction creates the liquidity pool, then trading continues on the canonical pool.</p>
      </section>

      {preview && (
        <section className="preview">
          <h2>Transaction preview — {preview.title}</h2>
          <p>To: <code>{preview.to}</code></p>
          <p>Value: {preview.value} wei</p>
          <p>Calldata: <code className="data">{preview.data}</code></p>
          <p>{preview.note}</p>
          <button disabled={busy || !account} onClick={sign}>{account ? 'Sign & send with wallet' : 'Connect wallet to sign'}</button>
        </section>
      )}
      <footer>Built with @ammora-protocol/sdk@0.4.4 · Testnet only — get test ETH from faucet.giwa.io · Never share your private key.</footer>
    </main>
  )
}

createRoot(document.getElementById('root')!).render(<React.StrictMode><App /></React.StrictMode>)
