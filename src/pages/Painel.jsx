import { useState, useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import { useAuth } from '../hooks/useAuth'
import { supabase } from '../lib/supabase'
import { ModalEnvio } from '../components/ModalEnvio'
import styles from './Painel.module.css'

const STATUS_LABEL = {
  pendente:  <span className="badge badge-pending">⏳ Pendente</span>,
  aberto:    <span className="badge badge-waiting">👁 Aberto</span>,
  assinado:  <span className="badge badge-signed">✓ Assinado</span>,
  expirado:  <span className="badge badge-expired">✗ Expirado</span>,
  cancelado: <span className="badge badge-expired">✗ Cancelado</span>,
}

export default function Painel() {
  const { profile, signOut, loading } = useAuth()
  const navigate = useNavigate()
  const [tab,       setTab]       = useState('dashboard')
  const [envios,    setEnvios]    = useState([])
  const [contratos, setContratos] = useState([])
  const [stats,     setStats]     = useState({ total: 0, assinados: 0, pendentes: 0, mes: 0 })
  const [modalOpen, setModalOpen] = useState(false)
  const [selectedContrato, setSelectedContrato] = useState(null)
  const [fetching, setFetching] = useState(true)

  useEffect(() => {
    if (!loading && !profile) navigate('/login')
  }, [loading, profile])

  useEffect(() => {
    if (profile) { fetchEnvios(); fetchContratos() }
  }, [profile])

  async function fetchEnvios() {
    setFetching(true)
    const { data } = await supabase
      .from('envios')
      .select('*, contratos(nome), profiles(nome)')
      .order('criado_em', { ascending: false })
      .limit(50)
    if (data) {
      setEnvios(data)
      const agora = new Date()
      const inicioMes = new Date(agora.getFullYear(), agora.getMonth(), 1)
      setStats({
        total:     data.length,
        assinados: data.filter(e => e.status === 'assinado').length,
        pendentes: data.filter(e => e.status === 'pendente' || e.status === 'aberto').length,
        mes:       data.filter(e => new Date(e.criado_em) >= inicioMes).length,
      })
    }
    setFetching(false)
  }

  async function fetchContratos() {
    const { data } = await supabase
      .from('contratos')
      .select('*')
      .eq('ativo', true)
      .order('nome')
    if (data) setContratos(data)
  }

  function abrirModal(contrato = null) {
    setSelectedContrato(contrato)
    setModalOpen(true)
  }

  async function handleEnvioSalvo() {
    setModalOpen(false)
    await fetchEnvios()
  }

  async function reenviarWhatsApp(envio) {
    const msg = encodeURIComponent(
      `Olá, ${envio.cliente_nome}! Segue o link para assinar seu contrato "${envio.contratos?.nome}":\n` +
      `${window.location.origin}/assinar/${envio.token_unico}`
    )
    window.open(`https://wa.me/55${envio.cliente_whatsapp.replace(/\D/g,'')}?text=${msg}`, '_blank')
  }

  if (loading) return <div className={styles.loadingFull}>Carregando...</div>

  return (
    <div className={styles.layout}>
      {/* Sidebar */}
      <aside className={styles.sidebar}>
        <div className={styles.sidebarLogo}>
          <div className={styles.logoMark}>
            <svg viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="2">
              <path d="M9 12l2 2 4-4M7 7h10a2 2 0 012 2v6a2 2 0 01-2 2H7a2 2 0 01-2-2V9a2 2 0 012-2z"/>
            </svg>
          </div>
          <span className={styles.logoText}>AssineJá</span>
        </div>

        {[
          { id: 'dashboard', icon: '▦', label: 'Painel' },
          { id: 'contratos', icon: '⊟', label: 'Contratos' },
          { id: 'envios',    icon: '➤', label: 'Histórico' },
        ].map(({ id, icon, label }) => (
          <button key={id} className={`${styles.navItem} ${tab === id ? styles.active : ''}`} onClick={() => setTab(id)}>
            <span>{icon}</span> {label}
          </button>
        ))}

        <div className={styles.spacer} />
        <div className={styles.sidebarUser}>
          <strong>{profile?.nome}</strong>
          <span>{profile?.email}</span>
          <button className={styles.signOutBtn} onClick={signOut}>Sair</button>
        </div>
      </aside>

      {/* Main */}
      <main className={styles.main}>

        {/* ── DASHBOARD ── */}
        {tab === 'dashboard' && (
          <>
            <div className={styles.header}>
              <div>
                <h1 className={styles.pageTitle}>Painel</h1>
                <p className={styles.pageSub}>{new Date().toLocaleDateString('pt-BR', { weekday:'long', year:'numeric', month:'long', day:'numeric' })}</p>
              </div>
              <button className="btn-primary" onClick={() => abrirModal()}>
                ＋ Novo envio
              </button>
            </div>

            <div className={styles.statsRow}>
              {[
                ['Total enviados', stats.total,     'todos os contratos'],
                ['Assinados',      stats.assinados,  `${stats.total ? Math.round(stats.assinados/stats.total*100) : 0}% de taxa`],
                ['Pendentes',      stats.pendentes,  'aguardando cliente'],
                ['Este mês',       stats.mes,        'novos envios'],
              ].map(([label, val, sub]) => (
                <div key={label} className={styles.statCard}>
                  <div className={styles.statLabel}>{label}</div>
                  <div className={styles.statValue}>{val}</div>
                  <div className={styles.statSub}>{sub}</div>
                </div>
              ))}
            </div>

            <div className={styles.section}>
              <h2 className={styles.sectionTitle}>Envios recentes</h2>
              <EnviosTable envios={envios.slice(0, 8)} onReenviar={reenviarWhatsApp} loading={fetching} />
            </div>
          </>
        )}

        {/* ── CONTRATOS ── */}
        {tab === 'contratos' && (
          <>
            <div className={styles.header}>
              <div>
                <h1 className={styles.pageTitle}>Contratos</h1>
                <p className={styles.pageSub}>Selecione um contrato para enviar</p>
              </div>
            </div>
            <div className={styles.section}>
              <div className={styles.contractsGrid}>
                {contratos.map(c => (
                  <div key={c.id} className={styles.contractCard}>
                    <span className={`${styles.ccType} ${c.tipo === 'pdf' ? styles.ccTypePdf : ''}`}>
                      {c.tipo === 'template' ? 'Template' : 'PDF'}
                    </span>
                    <div className={styles.ccName}>{c.nome}</div>
                    <div className={styles.ccDesc}>{c.descricao}</div>
                    <div className={styles.ccFooter}>
                      <button className="btn-primary" onClick={() => abrirModal(c)}>Enviar →</button>
                    </div>
                  </div>
                ))}
                {contratos.length === 0 && !fetching && (
                  <p style={{ color: 'var(--ink3)', fontSize: 14 }}>Nenhum contrato cadastrado ainda.</p>
                )}
              </div>
            </div>
          </>
        )}

        {/* ── HISTÓRICO ── */}
        {tab === 'envios' && (
          <>
            <div className={styles.header}>
              <div>
                <h1 className={styles.pageTitle}>Histórico de envios</h1>
                <p className={styles.pageSub}>{envios.length} registros</p>
              </div>
              <button className="btn-primary" onClick={() => abrirModal()}>＋ Novo envio</button>
            </div>
            <div className={styles.section}>
              <EnviosTable envios={envios} onReenviar={reenviarWhatsApp} loading={fetching} full />
            </div>
          </>
        )}
      </main>

      {/* Modal */}
      {modalOpen && (
        <ModalEnvio
          contratos={contratos}
          contratoInicial={selectedContrato}
          vendedorId={profile?.id}
          onClose={() => setModalOpen(false)}
          onSalvo={handleEnvioSalvo}
        />
      )}
    </div>
  )
}

function EnviosTable({ envios, onReenviar, loading, full = false }) {
  if (loading) return <p style={{ color: 'var(--ink3)', padding: '20px 0', fontSize: 14 }}>Carregando...</p>
  if (!envios.length) return <p style={{ color: 'var(--ink3)', padding: '20px 0', fontSize: 14 }}>Nenhum envio encontrado.</p>
  return (
    <div style={{ background: '#fff', border: '1px solid var(--paper3)', borderRadius: 12, overflow: 'hidden' }}>
      <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 14 }}>
        <thead>
          <tr>
            {['Cliente', 'Contrato', 'Enviado', full && 'CPF', 'Status', ''].filter(Boolean).map(h => (
              <th key={h} style={{ textAlign:'left', padding:'10px 14px', fontSize:11, fontWeight:600, textTransform:'uppercase', letterSpacing:'.06em', color:'var(--ink3)', borderBottom:'1.5px solid var(--paper3)', background:'var(--paper)', whiteSpace:'nowrap' }}>{h}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {envios.map(e => (
            <tr key={e.id} style={{ borderBottom: '1px solid var(--paper2)' }}>
              <td style={{ padding:'12px 14px' }}>
                <strong>{e.cliente_nome}</strong>
                <br /><span style={{ fontSize:12, color:'var(--ink3)' }}>{e.cliente_whatsapp}</span>
              </td>
              <td style={{ padding:'12px 14px', color:'var(--ink2)' }}>{e.contratos?.nome ?? '—'}</td>
              <td style={{ padding:'12px 14px', color:'var(--ink3)', fontSize:13, whiteSpace:'nowrap' }}>
                {new Date(e.criado_em).toLocaleDateString('pt-BR')}
              </td>
              {full && <td style={{ padding:'12px 14px', fontFamily:'monospace', fontSize:12, color:'var(--ink3)' }}>{e.cliente_cpf}</td>}
              <td style={{ padding:'12px 14px' }}>{STATUS_LABEL[e.status] ?? e.status}</td>
              <td style={{ padding:'12px 14px' }}>
                {e.status === 'assinado'
                  ? <a href={`${import.meta.env.VITE_SUPABASE_URL}/storage/v1/object/contratos-assinados/${e.id}/contrato-assinado.pdf`} target="_blank" rel="noreferrer" style={{ fontSize:12, color:'var(--accent2)', fontWeight:500 }}>PDF</a>
                  : <button onClick={() => onReenviar(e)} style={{ fontSize:12, background:'none', border:'1px solid var(--paper3)', color:'var(--ink3)', padding:'4px 10px', borderRadius:6, cursor:'pointer' }}>Reenviar</button>
                }
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
