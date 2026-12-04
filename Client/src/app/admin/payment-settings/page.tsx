'use client'

import { useState, useEffect, useRef, FormEvent } from 'react'
import Link from 'next/link'
import {
  QrCode,
  Phone,
  UploadCloud,
  Link as LinkIcon,
  CheckCircle2,
  AlertCircle,
  RefreshCw,
  Save,
  Trash2,
  ExternalLink,
  RotateCcw,
} from 'lucide-react'
import { formatBdPhoneBengali, normalizeBdPhoneInput } from '../../../data/mockData'
import { apiClient, PaymentSettings } from '../../../lib/apiClient'
import { sanitizeExternalHref } from '../../../lib/safeUrl'
import ProtectedRoute from '../../../components/ProtectedRoute'
import AdminNav from '../../../components/AdminNav'
import PaymentQrDisplay from '../../../components/PaymentQrDisplay'

type ChannelKey = 'bkash' | 'nagad'

interface ChannelDraft {
  number: string
  uploadMode: 'UPLOAD' | 'URL'
  savedQrUrl: string | null
  externalUrlInput: string
  pendingFile: File | null
  pendingPreviewUrl: string | null
  qrCleared: boolean
}

const BD_PHONE_REGEX = /^01[3-9]\d{8}$/
const MAX_QR_BYTES = 4 * 1024 * 1024
const ALLOWED_QR_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp'])

const CHANNEL_CONFIGS = [
  {
    key: 'bkash' as const,
    displayMethod: 'bKash' as const,
    title: 'bKash (বিকাশ)',
    subtitle: 'Personal / Send Money',
    accentText: 'text-[#e2136e]',
    accentBorder: 'border-[#e2136e]/30',
    accentBg: 'bg-[#e2136e]/10',
    accentRing: 'focus:border-[#e2136e]',
    placeholder: '017XXXXXXXX',
  },
  {
    key: 'nagad' as const,
    displayMethod: 'Nagad' as const,
    title: 'Nagad (নগদ)',
    subtitle: 'Personal / Send Money',
    accentText: 'text-[#f7941d]',
    accentBorder: 'border-[#f7941d]/30',
    accentBg: 'bg-[#f7941d]/10',
    accentRing: 'focus:border-[#f7941d]',
    placeholder: '018XXXXXXXX',
  },
] as const

function isExternalUrl(url: string | null | undefined): boolean {
  if (!url) return false
  return url.startsWith('http://') || url.startsWith('https://') || url.startsWith('/uploads/')
}

function buildDraftFromSettings(
  number: string,
  qrUrl: string | null
): ChannelDraft {
  const external = isExternalUrl(qrUrl)
  return {
    number: number || '01700000000',
    uploadMode: external ? 'URL' : 'UPLOAD',
    savedQrUrl: qrUrl || null,
    externalUrlInput: external && qrUrl ? qrUrl : '',
    pendingFile: null,
    pendingPreviewUrl: null,
    qrCleared: false,
  }
}

function AdminPaymentSettingsContent() {
  const [serverSettings, setServerSettings] = useState<PaymentSettings | null>(null)
  const [drafts, setDrafts] = useState<Record<ChannelKey, ChannelDraft>>({
    bkash: buildDraftFromSettings('01700000000', null),
    nagad: buildDraftFromSettings('01700000000', null),
  })
  const [channelErrors, setChannelErrors] = useState<Partial<Record<ChannelKey, string>>>({})
  const [isLoading, setIsLoading] = useState(true)
  const [isSaving, setIsSaving] = useState(false)
  const [notification, setNotification] = useState<{
    type: 'success' | 'error'
    text: string
  } | null>(null)

  const fileInputRefs = useRef<Record<ChannelKey, HTMLInputElement | null>>({
    bkash: null,
    nagad: null,
  })
  const draftsRef = useRef(drafts)
  draftsRef.current = drafts

  const revokePreviewUrl = (url?: string | null) => {
    if (url && url.startsWith('blob:')) {
      URL.revokeObjectURL(url)
    }
  }

  useEffect(() => {
    return () => {
      revokePreviewUrl(draftsRef.current.bkash.pendingPreviewUrl)
      revokePreviewUrl(draftsRef.current.nagad.pendingPreviewUrl)
    }
  }, [])

  useEffect(() => {
    if (notification) {
      const timer = setTimeout(() => setNotification(null), 5000)
      return () => clearTimeout(timer)
    }
  }, [notification])

  const applySettingsToDrafts = (settings: PaymentSettings) => {
    setDrafts((prev) => {
      revokePreviewUrl(prev.bkash.pendingPreviewUrl)
      revokePreviewUrl(prev.nagad.pendingPreviewUrl)
      return {
        bkash: buildDraftFromSettings(settings.bkashNumber, settings.bkashQrUrl),
        nagad: buildDraftFromSettings(settings.nagadNumber, settings.nagadQrUrl),
      }
    })
    setServerSettings(settings)
    setChannelErrors({})
  }

  const loadSettings = async () => {
    try {
      setIsLoading(true)
      const res = await apiClient.getAdminPaymentSettings()
      if (res.data?.settings) {
        applySettingsToDrafts(res.data.settings)
      }
    } catch (err: any) {
      setNotification({
        type: 'error',
        text: err?.message || 'পেমেন্ট সেটিংস লোড করা যায়নি।',
      })
    } finally {
      setIsLoading(false)
    }
  }

  useEffect(() => {
    loadSettings()
  }, [])

  const updateChannelDraft = (
    channel: ChannelKey,
    updater: (prev: ChannelDraft) => ChannelDraft
  ) => {
    setDrafts((prev) => ({
      ...prev,
      [channel]: updater(prev[channel]),
    }))
    setChannelErrors((prev) => ({ ...prev, [channel]: undefined }))
  }

  const handleFileSelect = (channel: ChannelKey, file?: File) => {
    if (!file) return

    if (!ALLOWED_QR_TYPES.has(file.type)) {
      setChannelErrors((prev) => ({
        ...prev,
        [channel]: 'শুধুমাত্র JPG, PNG অথবা WebP ফরম্যাটের QR কোড ছবি আপলোড করা যাবে।',
      }))
      return
    }

    if (file.size > MAX_QR_BYTES) {
      setChannelErrors((prev) => ({
        ...prev,
        [channel]: 'ছবির সাইজ সর্বোচ্চ ৪ মেগাবাইটের (4MB) মধ্যে হতে হবে।',
      }))
      return
    }

    const previewUrl = URL.createObjectURL(file)
    updateChannelDraft(channel, (prev) => {
      revokePreviewUrl(prev.pendingPreviewUrl)
      return {
        ...prev,
        uploadMode: 'UPLOAD',
        pendingFile: file,
        pendingPreviewUrl: previewUrl,
        qrCleared: false,
      }
    })
  }

  const handleModeSwitch = (channel: ChannelKey, mode: 'UPLOAD' | 'URL') => {
    updateChannelDraft(channel, (prev) => {
      if (mode === 'URL') {
        revokePreviewUrl(prev.pendingPreviewUrl)
        return {
          ...prev,
          uploadMode: 'URL',
          pendingFile: null,
          pendingPreviewUrl: null,
          qrCleared: false,
        }
      }
      return {
        ...prev,
        uploadMode: 'UPLOAD',
        qrCleared: false,
      }
    })
  }

  const handleClearQr = (channel: ChannelKey) => {
    if (fileInputRefs.current[channel]) {
      fileInputRefs.current[channel]!.value = ''
    }
    updateChannelDraft(channel, (prev) => {
      revokePreviewUrl(prev.pendingPreviewUrl)
      return {
        ...prev,
        savedQrUrl: null,
        externalUrlInput: '',
        pendingFile: null,
        pendingPreviewUrl: null,
        qrCleared: true,
      }
    })
  }

  const handleResetDrafts = () => {
    if (serverSettings) {
      applySettingsToDrafts(serverSettings)
    }
  }

  const handleSave = async (e: FormEvent) => {
    e.preventDefault()
    setNotification(null)

    const nextErrors: Partial<Record<ChannelKey, string>> = {}
    const normalizedNumbers: Record<ChannelKey, string> = {
      bkash: normalizeBdPhoneInput(drafts.bkash.number),
      nagad: normalizeBdPhoneInput(drafts.nagad.number),
    }

    for (const cfg of CHANNEL_CONFIGS) {
      const num = normalizedNumbers[cfg.key]
      const draft = drafts[cfg.key]

      if (!BD_PHONE_REGEX.test(num)) {
        nextErrors[cfg.key] = `সঠিক ১১ ডিজিটের ${cfg.displayMethod} মোবাইল নম্বর দিন (যেমন: 01700000000)।`
        continue
      }

      if (draft.uploadMode === 'URL' && draft.externalUrlInput.trim()) {
        const trimmedUrl = draft.externalUrlInput.trim()
        const isSafeLocal =
          trimmedUrl.startsWith('/uploads/') &&
          !trimmedUrl.includes('..') &&
          !trimmedUrl.includes('\\')
        if (!isSafeLocal && !sanitizeExternalHref(trimmedUrl)) {
          nextErrors[cfg.key] = 'QR কোডের জন্য বৈধ http:// বা https:// ইমেজ লিংক দিন।'
        }
      }
    }

    if (Object.keys(nextErrors).length > 0) {
      setChannelErrors(nextErrors)
      setNotification({
        type: 'error',
        text: 'অনুগ্রহ করে চিহ্নিত ফিল্ডগুলোর ভুল সংশোধন করুন।',
      })
      return
    }

    try {
      setIsSaving(true)

      const uploadedForChannel: Record<ChannelKey, boolean> = {
        bkash: false,
        nagad: false,
      }

      for (const cfg of CHANNEL_CONFIGS) {
        const file = drafts[cfg.key].pendingFile
        if (file) {
          await apiClient.uploadPaymentQr(cfg.key, file)
          uploadedForChannel[cfg.key] = true
        }
      }

      const payload: {
        bkashNumber: string
        nagadNumber: string
        bkashQrUrl?: string | null
        nagadQrUrl?: string | null
      } = {
        bkashNumber: normalizedNumbers.bkash,
        nagadNumber: normalizedNumbers.nagad,
      }

      if (!uploadedForChannel.bkash) {
        if (drafts.bkash.qrCleared) {
          payload.bkashQrUrl = null
        } else if (drafts.bkash.uploadMode === 'URL') {
          payload.bkashQrUrl = drafts.bkash.externalUrlInput.trim() || null
        }
      }

      if (!uploadedForChannel.nagad) {
        if (drafts.nagad.qrCleared) {
          payload.nagadQrUrl = null
        } else if (drafts.nagad.uploadMode === 'URL') {
          payload.nagadQrUrl = drafts.nagad.externalUrlInput.trim() || null
        }
      }

      const res = await apiClient.updatePaymentSettings(payload)
      if (res.data?.settings) {
        applySettingsToDrafts(res.data.settings)
      }

      setNotification({
        type: 'success',
        text: res.message || 'বিকাশ ও নগদ পেমেন্ট সেটিংস সফলভাবে আপডেট করা হয়েছে।',
      })
    } catch (err: any) {
      setNotification({
        type: 'error',
        text: err?.message || 'পেমেন্ট সেটিংস সংরক্ষণ করা যায়নি। আবার চেষ্টা করুন।',
      })
    } finally {
      setIsSaving(false)
    }
  }

  return (
    <main className="mx-auto max-w-[1240px] px-5 py-12 lg:px-8">
      <AdminNav />

      {/* Page Header */}
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <div className="inline-flex items-center gap-2 rounded-full border border-[#b7f34a]/30 bg-[#b7f34a]/10 px-3 py-1 text-xs font-bold text-[#b7f34a]">
            <QrCode className="h-3.5 w-3.5" />
            পেমেন্ট গেটওয়ে কনফিগারেশন
          </div>
          <h1 className="mt-2 font-display text-3xl font-black text-white">
            বিকাশ ও নগদ নম্বর এবং QR কোড সেটিংস
          </h1>
          <p className="mt-1 text-xs text-slate-400">
            কোর্স পেমেন্ট পেজে শিক্ষার্থীদের জন্য প্রদর্শিত bKash এবং Nagad Send Money নম্বর ও ঐচ্ছিক QR কোড এখান থেকে আপডেট করুন।
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Link
            href="/courses/hsc-academic/payment"
            target="_blank"
            className="inline-flex items-center gap-2 rounded-xl border border-[#232d38] bg-[#182029] px-4 py-2.5 text-xs font-semibold text-slate-300 transition hover:bg-[#202b37] hover:text-white"
          >
            <ExternalLink className="h-3.5 w-3.5" />
            পেমেন্ট পেজ দেখুন
          </Link>
          <button
            type="button"
            onClick={loadSettings}
            disabled={isLoading || isSaving}
            className="secondary-button !text-xs !py-2.5 inline-flex items-center gap-2 disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${isLoading ? 'animate-spin' : ''}`} />
            রিফ্রেশ করুন
          </button>
        </div>
      </div>

      {/* Feedback Toast */}
      {notification && (
        <div
          className={`mt-6 flex items-center gap-2.5 rounded-2xl border p-4 text-xs font-semibold ${
            notification.type === 'success'
              ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300'
              : 'border-rose-500/30 bg-rose-500/10 text-rose-300'
          }`}
        >
          {notification.type === 'success' ? (
            <CheckCircle2 className="h-4 w-4 flex-shrink-0" />
          ) : (
            <AlertCircle className="h-4 w-4 flex-shrink-0" />
          )}
          <span>{notification.text}</span>
        </div>
      )}

      {/* Last Updated Audit Banner */}
      {serverSettings?.updatedBy && (
        <div className="mt-5 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/[.06] bg-white/[.02] px-4 py-2.5 text-[11px] text-slate-400">
          <span>
            সর্বশেষ আপডেট করেছেন:{' '}
            <strong className="text-slate-200">{serverSettings.updatedBy}</strong>
          </span>
          {serverSettings.updatedAt && (
            <span>
              সময়:{' '}
              {new Date(serverSettings.updatedAt).toLocaleString('bn-BD', {
                dateStyle: 'medium',
                timeStyle: 'short',
              })}
            </span>
          )}
        </div>
      )}

      {/* Settings Form */}
      <form onSubmit={handleSave} className="mt-8 space-y-6">
        <div className="grid gap-6 lg:grid-cols-2">
          {CHANNEL_CONFIGS.map((cfg) => {
            const draft = drafts[cfg.key]
            const normalized = normalizeBdPhoneInput(draft.number)
            const isValidPhone = BD_PHONE_REGEX.test(normalized)
            const formattedBn = formatBdPhoneBengali(draft.number)

            const effectiveSavedUrl = draft.qrCleared
              ? null
              : draft.uploadMode === 'URL'
              ? draft.externalUrlInput.trim() || null
              : draft.savedQrUrl

            const hasCustomQr = Boolean(draft.pendingPreviewUrl || effectiveSavedUrl)

            return (
              <section
                key={cfg.key}
                className={`rounded-3xl border ${cfg.accentBorder} bg-[#131b24] p-6 shadow-xl`}
              >
                {/* Card Header */}
                <div className="flex items-center justify-between border-b border-[#232d38] pb-4">
                  <div>
                    <span
                      className={`inline-flex items-center rounded-lg px-2.5 py-1 text-[11px] font-bold ${cfg.accentBg} ${cfg.accentText}`}
                    >
                      {cfg.subtitle}
                    </span>
                    <h2 className={`mt-2 font-display text-2xl font-black ${cfg.accentText}`}>
                      {cfg.title}
                    </h2>
                  </div>
                  <div className="text-right">
                    <span className="block text-[10px] uppercase tracking-wider text-slate-500">
                      স্টুডেন্ট প্রিভিউ
                    </span>
                    <strong className="font-mono text-sm text-white">{formattedBn || '—'}</strong>
                  </div>
                </div>

                {channelErrors[cfg.key] && (
                  <div className="mt-4 flex items-center gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-300">
                    <AlertCircle className="h-4 w-4 flex-shrink-0" />
                    <span>{channelErrors[cfg.key]}</span>
                  </div>
                )}

                {/* Mobile Number Field */}
                <div className="mt-5">
                  <label
                    htmlFor={`payment-number-${cfg.key}`}
                    className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold text-slate-200"
                  >
                    <Phone className="h-3.5 w-3.5 text-slate-400" />
                    <span>{cfg.displayMethod} Send Money নম্বর *</span>
                  </label>
                  <input
                    id={`payment-number-${cfg.key}`}
                    type="tel"
                    required
                    value={draft.number}
                    onChange={(e) => {
                      const val = e.target.value
                      updateChannelDraft(cfg.key, (prev) => ({ ...prev, number: val }))
                    }}
                    placeholder={cfg.placeholder}
                    className={`w-full rounded-xl border border-[#232d38] bg-[#0c1218] px-4 py-3 font-mono text-sm text-white placeholder-slate-500 focus:outline-none ${cfg.accentRing}`}
                  />
                  <div className="mt-1.5 flex items-center justify-between text-[11px]">
                    <span className={isValidPhone ? 'text-emerald-400' : 'text-amber-400'}>
                      {isValidPhone
                        ? `✓ বৈধ নম্বর • পেমেন্ট পেজে দেখাবে: ${formattedBn}`
                        : '১১ ডিজিটের বাংলাদেশি মোবাইল নম্বর দিন (যেমন: 017XXXXXXXX)'}
                    </span>
                  </div>
                </div>

                {/* QR Code Upload / URL Box */}
                <div className="mt-6 rounded-2xl border border-[#232d38] bg-[#0c1218] p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-slate-200">
                      {cfg.displayMethod} QR কোড ছবি (ঐচ্ছিক)
                    </span>

                    <div className="flex items-center gap-1 rounded-lg bg-[#182029] p-0.5">
                      <button
                        type="button"
                        onClick={() => handleModeSwitch(cfg.key, 'UPLOAD')}
                        className={`rounded-md px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                          draft.uploadMode === 'UPLOAD'
                            ? 'bg-[#b7f34a] text-black'
                            : 'text-slate-400 hover:text-white'
                        }`}
                      >
                        কম্পিউটার থেকে আপলোড
                      </button>
                      <button
                        type="button"
                        onClick={() => handleModeSwitch(cfg.key, 'URL')}
                        className={`rounded-md px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                          draft.uploadMode === 'URL'
                            ? 'bg-[#b7f34a] text-black'
                            : 'text-slate-400 hover:text-white'
                        }`}
                      >
                        সরাসরি ইমেজ লিংক
                      </button>
                    </div>
                  </div>

                  <div className="mt-4 flex flex-col items-center gap-4 sm:flex-row sm:items-start">
                    {/* QR Preview */}
                    <div className="flex flex-col items-center">
                      <PaymentQrDisplay
                        method={cfg.displayMethod}
                        qrUrl={effectiveSavedUrl}
                        previewBlobUrl={draft.pendingPreviewUrl}
                        sizeClass="size-36"
                        emptyFallback={
                          <div className="mx-auto size-36 rounded-2xl border border-dashed border-[#2b3745] bg-[#131b24] p-3 flex flex-col items-center justify-center text-center">
                            <QrCode className="h-8 w-8 text-slate-500" />
                            <span className="mt-2 text-[11px] font-semibold text-slate-400">
                              QR কোড সেট করা নেই
                            </span>
                          </div>
                        }
                      />
                      <span className="mt-1.5 text-[10px] text-slate-400">
                        {draft.pendingFile
                          ? 'নতুন নির্বাচিত QR (সংরক্ষণের অপেক্ষায়)'
                          : hasCustomQr
                          ? 'কাস্টম QR সক্রিয় (পেমেন্ট পেজে দেখাবে)'
                          : 'ঐচ্ছিক • পেমেন্ট পেজে QR দেখাবে না'}
                      </span>
                      {hasCustomQr && (
                        <button
                          type="button"
                          onClick={() => handleClearQr(cfg.key)}
                          className="mt-2 inline-flex items-center gap-1 rounded-lg border border-rose-500/30 bg-rose-500/10 px-2.5 py-1 text-[11px] font-semibold text-rose-300 transition hover:bg-rose-500/20"
                        >
                          <Trash2 className="h-3 w-3" />
                          QR রিমুভ করুন
                        </button>
                      )}
                    </div>

                    {/* Input Controls */}
                    <div className="w-full flex-1">
                      {draft.uploadMode === 'UPLOAD' ? (
                        <div>
                          <input
                            type="file"
                            ref={(el) => {
                              fileInputRefs.current[cfg.key] = el
                            }}
                            accept="image/jpeg,image/png,image/webp"
                            onChange={(e) => handleFileSelect(cfg.key, e.target.files?.[0])}
                            className="hidden"
                            id={`qr-upload-${cfg.key}`}
                          />
                          <label
                            htmlFor={`qr-upload-${cfg.key}`}
                            className="flex cursor-pointer flex-col items-center justify-center rounded-xl border border-dashed border-[#2b3745] bg-[#131b24] p-5 text-center transition-colors hover:border-[#b7f34a] hover:bg-[#182330]"
                          >
                            <UploadCloud className="h-6 w-6 text-slate-400" />
                            <span className="mt-2 text-xs font-semibold text-slate-200">
                              {draft.pendingFile
                                ? draft.pendingFile.name
                                : `ক্লিক করে ${cfg.displayMethod} QR ছবি সিলেক্ট করুন`}
                            </span>
                            <span className="mt-1 text-[10px] text-slate-500">
                              JPG, PNG অথবা WebP (সর্বোচ্চ ৪ মেগাবাইট)
                            </span>
                          </label>
                        </div>
                      ) : (
                        <div>
                          <label
                            htmlFor={`qr-url-${cfg.key}`}
                            className="mb-1.5 block text-[11px] font-medium text-slate-300"
                          >
                            {cfg.displayMethod} QR কোডের ইমেজ URL
                          </label>
                          <div className="relative">
                            <LinkIcon className="absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-500" />
                            <input
                              id={`qr-url-${cfg.key}`}
                              type="url"
                              placeholder="https://example.com/qr-code.png"
                              value={draft.externalUrlInput}
                              onChange={(e) => {
                                const val = e.target.value
                                updateChannelDraft(cfg.key, (prev) => ({
                                  ...prev,
                                  externalUrlInput: val,
                                  qrCleared: false,
                                }))
                              }}
                              className="w-full rounded-xl border border-[#232d38] bg-[#131b24] py-2.5 pl-9 pr-3 text-xs text-white placeholder-slate-500 focus:border-[#b7f34a] focus:outline-none"
                            />
                          </div>
                          <span className="mt-1.5 block text-[10px] leading-relaxed text-slate-500">
                            সরাসরি অনলাইন ইমেজ লিংক দিন অথবা খালি রেখে সংরক্ষণ করলে পেমেন্ট পেজে QR কোড দেখাবে না।
                          </span>
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              </section>
            )
          })}
        </div>

        {/* Save Footer Bar */}
        <div className="flex flex-col items-center justify-between gap-4 rounded-2xl border border-[#232d38] bg-[#131b24] p-5 sm:flex-row">
          <p className="text-xs text-slate-400">
            সংরক্ষণ করার সাথে সাথে সকল কোর্সের পেমেন্ট পেজে নতুন নম্বর (এবং সেট করা থাকলে QR কোড) প্রদর্শিত হবে।
          </p>

          <div className="flex w-full items-center justify-end gap-3 sm:w-auto">
            <button
              type="button"
              onClick={handleResetDrafts}
              disabled={isSaving || isLoading}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[#232d38] px-4 py-2.5 text-xs font-semibold text-slate-300 transition hover:bg-[#182029] disabled:opacity-50"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              রিসেট
            </button>
            <button
              type="submit"
              disabled={isSaving || isLoading}
              className="inline-flex items-center gap-2 rounded-xl bg-[#b7f34a] px-6 py-2.5 text-xs font-bold text-black shadow-lg shadow-[#b7f34a]/20 transition hover:bg-[#cbf968] disabled:opacity-50"
            >
              <Save className="h-4 w-4" />
              {isSaving ? 'সংরক্ষণ হচ্ছে...' : 'পরিবর্তন সংরক্ষণ করুন'}
            </button>
          </div>
        </div>
      </form>
    </main>
  )
}

export default function AdminPaymentSettingsPage() {
  return (
    <ProtectedRoute allowedRoles={['ADMIN']}>
      <AdminPaymentSettingsContent />
    </ProtectedRoute>
  )
}
