import { useState, useEffect, useRef } from 'react'
import { useParams } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { gerarPDFAssinado } from '../lib/gerarPDF'
import { SignatureCanvas } from '../components/SignatureCanvas'
import styles from './Assinar.module.css'

const STEPS = ['Identificação', 'Contrato', 'Assinatura', 'Conclusão']

export default function Assinar() {
  const { token } = useParams()
  const [step,    setStep]    = useState(1)
  const [envio,   setEnvio]   = useState(null)
  const [erro,    setErro]    = useState('')
  const [loading, setLoading] = useState(true)
  const [aceite,  setAceite]  = useState(false)
  const [gerando, setGerando] = useState(false)
  const [pdfData, setPdfData] = useState(null) // { bytes, nomeArquivo }

  const sigRef = useRef(null)

  // Captura IP
  const [ip, setIp] = useState('—')
  useEffect(() => {
    fetch('https://api.ipify.org?format=json')
      .then(r => r.json()).then(d => setIp(d.ip)).catch(() => {})
  }, [])

  // Carrega envio pelo token
  useEffect(() => {
    async function carregar() {
      const { data, error } = await supabase.rpc('get_envio_por_token', { p_token: token })
      if (error || !data?.length) {
        setErro('Link inválido ou expirado. Solicite um novo link ao seu vendedor.')
      } else {
        setEnvio(data[0])
        // Registra evento "link_aberto"
        await supabase.from('auditoria').insert({
          envio_id:   data[0].id,
          evento:     'link_aberto',
          ip_address: ip !== '—' ? ip : null,
          user_agent: navigator.userAgent,
        })
        // Atualiza status para 'aberto'
        await supabase.from('envios').update({ status: 'aberto' }).eq('id', data[0].id).eq('status', 'pendente')
      }
      setLoading(false)
    }
    if (token) carregar()
  }, [token])

  async function confirmarIdentificacao() {
    await supabase.from('auditoria').insert({ envio_id: envio.id, evento: 'identificacao_confirmada', ip_address: ip !== '—' ? ip : null })
    setStep(2)
  }

  async function confirmarLeitura() {
    await supabase.from('auditoria').insert({ envio_id: envio.id, evento: 'contrato_lido_e_aceito', ip_address: ip !== '—' ? ip : null })
    setStep(3)
  }

  async function confirmarAssinatura() {
    if (!sigRef.current?.hasSignature) {
      alert('Por favor, assine no campo antes de confirmar.'); return
    }
    setGerando(true)
    try {
      const sigBase64 = sigRef.current.toBase64()
      const agora     = new Date().toISOString()

      // Gera PDF
      const resultado = await gerarPDFAssinado({
        contrato: {
          titulo:  envio.contrato_nome,
          empresa: 'ITESC',
          token:   envio.id,
          corpo:   envio.conteudo_html
            ? envio.conteudo_html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim()
            : 'Contrato de adesão conforme condições gerais vigentes.',
        },
        cliente: {
          nome:     envio.cliente_nome,
          cpf:      envio.cliente_cpf,
          whatsapp: '—',
        },
        vendedor: { nome: envio.vendedor_nome, matricula: '—' },
        sigCliente:  sigBase64,
        sigVendedor: null,
        auditoria: { ip, timestamp: agora, userAgent: navigator.userAgent },
      })

      // Upload do PDF no Storage
      const { error: upErr } = await supabase.storage
        .from('contratos-assinados')
        .upload(`${envio.id}/contrato-assinado.pdf`, resultado.bytes, {
          contentType: 'application/pdf', upsert: true,
        })
      if (upErr) console.warn('Upload storage:', upErr.message)

      // Salva assinatura no banco
      await supabase.from('assinaturas').insert({
        envio_id:       envio.id,
        tipo:           'cliente',
        imagem_base64:  sigBase64,
        ip_address:     ip !== '—' ? ip : null,
        user_agent:     navigator.userAgent,
        hash_documento: resultado.hash,
        nome_confirmado: envio.cliente_nome,
        cpf_confirmado:  envio.cliente_cpf,
      })

      // Atualiza status do envio
      await supabase.from('envios').update({ status: 'assinado' }).eq('id', envio.id)

      // Registra auditoria
      await supabase.from('auditoria').insert({
        envio_id:  envio.id,
        evento:    'assinatura_cliente',
        ip_address: ip !== '—' ? ip : null,
        user_agent: navigator.userAgent,
        metadata:  { hash: resultado.hash },
      })

      setPdfData(resultado)
      setStep(4)
    } catch (e) {
      alert('Erro ao gerar PDF: ' + e.message)
      console.error(e)
    }
    setGerando(false)
  }

  function baixarPDF() {
    if (!pdfData) return
    const blob = new Blob([pdfData.bytes], { type: 'application/pdf' })
    const url  = URL.createObjectURL(blob)
    const a    = document.createElement('a')
    a.href = url; a.download = pdfData.nomeArquivo; a.click()
    URL.revokeObjectURL(url)
  }

  // ── Renders ──────────────────────────────────────────────

  if (loading) return (
    <div className={styles.centered}>
      <div className={styles.spinner} />
      <p>Carregando contrato...</p>
    </div>
  )

  if (erro) return (
    <div className={styles.centered}>
      <div className={styles.erroIcon}>✗</div>
      <h2>Link inválido</h2>
      <p>{erro}</p>
    </div>
  )

  return (
    <div className={styles.wrap}>
      {/* Topbar */}
      <div className={styles.topbar}>
        <div className={styles.logoMark}>
          <svg viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="2">
            <path d="M9 12l2 2 4-4M7 7h10a2 2 0 012 2v6a2 2 0 01-2 2H7a2 2 0 01-2-2V9a2 2 0 012-2z"/>
          </svg>
        </div>
        <span className={styles.logoText}>AssineJá</span>
        <span className={styles.contratoBadge}>{envio?.contrato_nome}</span>
      </div>

      <div className={styles.content}>
        {/* Steps */}
        <div className={styles.stepsBar}>
          {STEPS.map((label, i) => {
            const n = i + 1
            const done   = n < step
            const active = n === step
            return (
              <div key={n} className={`${styles.stepItem} ${done ? styles.done : ''} ${active ? styles.active : ''}`}>
                <div className={styles.stepDot}>{done ? '✓' : n}</div>
                <div className={styles.stepLabel}>{label}</div>
              </div>
            )
          })}
        </div>

        {/* PASSO 1 */}
        {step === 1 && (
          <div className={styles.stepPanel}>
            <h2 className={styles.stepTitle}>Sua identificação</h2>
            <p className={styles.stepSub}>Confirme seus dados antes de prosseguir</p>

            <div className={styles.infoCard}>
              <div className={styles.infoRow}><span>Contrato</span><strong>{envio?.contrato_nome}</strong></div>
              <div className={styles.infoRow}><span>Enviado por</span><strong>{envio?.vendedor_nome}</strong></div>
              <div className={styles.infoRow}><span>Empresa</span><strong>ITESC</strong></div>
            </div>

            <div className="field">
              <label>Seu nome completo</label>
              <input type="text" defaultValue={envio?.cliente_nome} readOnly style={{ background: 'var(--paper2)' }} />
            </div>
            <div className="field">
              <label>Seu CPF</label>
              <input type="text" defaultValue={envio?.cliente_cpf} readOnly style={{ background: 'var(--paper2)' }} />
            </div>

            <div className={styles.nav}>
              <button className="btn-primary lg full" onClick={confirmarIdentificacao}>
                Ler contrato →
              </button>
            </div>
          </div>
        )}

        {/* PASSO 2 */}
        {step === 2 && (
          <div className={styles.stepPanel}>
            <h2 className={styles.stepTitle}>Leia o contrato</h2>
            <p className={styles.stepSub}>Leia com atenção todos os termos antes de assinar</p>

            <div className={styles.docPreview}>
              <div className={styles.docHeader}>
                📄 {envio?.contrato_nome}
              </div>
              <div className={styles.docBody}
                dangerouslySetInnerHTML={{ __html: envio?.conteudo_html ?? '<p>Contrato de adesão conforme condições gerais vigentes.</p>' }}
              />
            </div>

            <label className={styles.aceiteBlock}>
              <input type="checkbox" checked={aceite} onChange={e => setAceite(e.target.checked)} />
              <span>Li e concordo com todos os termos do contrato acima, incluindo as condições de cobertura, pagamento, carências e política de privacidade.</span>
            </label>

            <div className={styles.nav}>
              <button className="btn-ghost" onClick={() => setStep(1)}>← Voltar</button>
              <button className="btn-primary lg" onClick={confirmarLeitura} disabled={!aceite}>
                Assinar →
              </button>
            </div>
          </div>
        )}

        {/* PASSO 3 */}
        {step === 3 && (
          <div className={styles.stepPanel}>
            <h2 className={styles.stepTitle}>Sua assinatura</h2>
            <p className={styles.stepSub}>Assine com o dedo ou mouse no campo abaixo</p>

            <SignatureCanvas
              label="Assinatura"
              onRef={ref => { sigRef.current = ref }}
            />

            <div className={styles.auditNote}>
              ℹ️ Ao confirmar, serão registrados automaticamente: IP, data/hora UTC e hash SHA-256 do documento.
            </div>

            <div className={styles.nav}>
              <button className="btn-ghost" onClick={() => setStep(2)}>← Voltar</button>
              <button className="btn-primary lg" onClick={confirmarAssinatura} disabled={gerando}>
                {gerando ? 'Gerando PDF...' : 'Confirmar assinatura →'}
              </button>
            </div>
          </div>
        )}

        {/* PASSO 4 */}
        {step === 4 && (
          <div className={styles.successPanel}>
            <div className={styles.successIcon}>✓</div>
            <h2>Contrato assinado!</h2>
            <p>Sua assinatura foi registrada com sucesso. Guarde uma cópia para seus registros.</p>

            <div className={styles.successDetails}>
              <div className={styles.detRow}><span>Documento</span><strong>{envio?.contrato_nome}</strong></div>
              <div className={styles.detRow}><span>Assinado por</span><strong>{envio?.cliente_nome}</strong></div>
              <div className={styles.detRow}><span>Data/hora</span><strong>{new Date().toLocaleString('pt-BR')}</strong></div>
              {pdfData && <div className={styles.detRow}><span>Hash</span><code>{pdfData.hash.slice(0, 24)}...</code></div>}
            </div>

            {pdfData && (
              <button className="btn-primary lg" onClick={baixarPDF}>
                ↓ Baixar PDF assinado
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  )
}
