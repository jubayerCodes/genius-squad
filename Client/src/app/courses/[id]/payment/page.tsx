'use client'

import { use, useState, useEffect, FormEvent } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import {
  INITIAL_COURSES,
  Course,
  Enrollment,
  saveEnrollment,
  formatBdPhoneBengali,
  toBengaliNumber,
} from '../../../../data/mockData'
import { useAuth } from '../../../../context/AuthContext'
import { apiClient, PaymentSettings } from '../../../../lib/apiClient'
import { sanitizeImageSrc } from '../../../../lib/safeUrl'
import PaymentQrDisplay from '../../../../components/PaymentQrDisplay'

export default function CoursePaymentPage({
  params,
}: {
  params: Promise<{ id: string }>
}) {
  const resolvedParams = use(params)
  const router = useRouter()
  const { user, pendingEnrollmentData, setEnrollments } = useAuth()

  const initialCourse = INITIAL_COURSES.find((c) => c.id === resolvedParams.id)
  const [course, setCourse] = useState<Course | undefined>(initialCourse)
  const [isLoadingCourse, setIsLoadingCourse] = useState(!initialCourse)

  const [paymentSettings, setPaymentSettings] = useState<PaymentSettings>({
    bkashNumber: '01700000000',
    nagadNumber: '01700000000',
    bkashQrUrl: null,
    nagadQrUrl: null,
  })
  const [isLoadingSettings, setIsLoadingSettings] = useState(true)

  const [method, setMethod] = useState<'bKash' | 'Nagad'>('bKash')
  const [senderNumber, setSenderNumber] = useState(pendingEnrollmentData?.phone || user?.phone || '')
  const [transactionId, setTransactionId] = useState('')
  const [copied, setCopied] = useState(false)
  const [errorMsg, setErrorMsg] = useState('')
  const [isSubmitting, setIsSubmitting] = useState(false)

  useEffect(() => {
    let mounted = true

    const loadPaymentSettings = async () => {
      try {
        const res = await apiClient.getPaymentSettings()
        if (mounted && res.data?.settings) {
          setPaymentSettings(res.data.settings)
        }
      } catch {
        // Retain safe defaults if settings endpoint is temporarily unavailable
      } finally {
        if (mounted) {
          setIsLoadingSettings(false)
        }
      }
    }

    const loadLiveCourse = async () => {
      try {
        const res = await apiClient.getCourse(resolvedParams.id)
        if (mounted && res.data?.course) {
          const c = res.data.course
          setCourse({
            id: c.id,
            title: c.title,
            subtitle: c.subtitle || '',
            level: c.level === 'SSC' || c.level === 'HSC' ? c.level : 'SSC',
            price: typeof c.price === 'number' ? `৳${toBengaliNumber(c.price)}` : c.price || '৳০',
            rawPrice: typeof c.price === 'number' ? c.price : 0,
            oldPrice: typeof c.oldPrice === 'number' ? `৳${toBengaliNumber(c.oldPrice)}` : c.oldPrice || '',
            subjects: c.subjects || [],
            features: c.services || c.features || [],
            description: c.description || c.subtitle || '',
            accent: c.accent || '#b7f34a',
            thumbnailUrl: c.thumbnailUrl || null,
          })
        }
      } catch {
        // Fallback to initial static catalog if offline
      } finally {
        if (mounted) {
          setIsLoadingCourse(false)
        }
      }
    }

    loadPaymentSettings()
    loadLiveCourse()

    return () => {
      mounted = false
    }
  }, [resolvedParams.id])

  const rawTargetNumber =
    method === 'bKash' ? paymentSettings.bkashNumber : paymentSettings.nagadNumber
  const formattedTargetNumber = formatBdPhoneBengali(rawTargetNumber)
  const activeQrUrl =
    method === 'bKash' ? paymentSettings.bkashQrUrl : paymentSettings.nagadQrUrl
  const hasActiveQr = Boolean(!isLoadingSettings && sanitizeImageSrc(activeQrUrl, ''))

  if (isLoadingCourse && !course) {
    return (
      <main className="mx-auto max-w-[760px] px-5 py-24 text-center">
        <div className="mx-auto h-8 w-8 animate-spin rounded-full border-2 border-[#b7f34a] border-t-transparent" />
        <p className="mt-4 text-sm text-slate-400">কোর্সের তথ্য লোড হচ্ছে...</p>
      </main>
    )
  }

  if (!course) {
    return (
      <main className="mx-auto max-w-[1240px] px-5 py-24 text-center">
        <h1 className="text-2xl font-bold text-white">কোর্সটি পাওয়া যায়নি</h1>
        <p className="mt-2 text-slate-400">আপনার অনুরোধকৃত কোর্সটির সঠিক লিংক দিন।</p>
        <Link href="/" className="primary-button mt-6 inline-flex">
          সকল কোর্স দেখুন
        </Link>
      </main>
    )
  }

  const handleCopy = () => {
    navigator.clipboard.writeText(rawTargetNumber)
    setCopied(true)
    setTimeout(() => setCopied(false), 2000)
  }

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    setErrorMsg('')
    setIsSubmitting(true)

    const cleanTrx = transactionId.trim().toUpperCase()

    // Local validation
    if (cleanTrx.length < 6 || cleanTrx.length > 20) {
      setErrorMsg('সঠিক ট্রানজেকশন আইডি দিন (৬ থেকে ২০ অক্ষর)।')
      setIsSubmitting(false)
      return
    }

    try {
      if (!user) {
        setErrorMsg('এনরোলমেন্ট নিশ্চিত করতে অনুগ্রহ করে প্রথমে লগইন করুন।')
        setIsSubmitting(false)
        router.push(`/login?redirect=/courses/${course.id}/payment`)
        return
      }

      // Call live backend API (/api/v1/enrollments)
      const apiRes = await apiClient.createEnrollment({
        courseId: course.id,
        paymentMethod: method === 'bKash' ? 'BKASH' : 'NAGAD',
        senderNumber,
        transactionId: cleanTrx,
      })

      // Sync local state
      const newEnrollment: Enrollment = {
        id: apiRes.data?.enrollment?.id || `enr_${Date.now()}`,
        userId: user?.id || 'usr_student_demo',
        studentName: pendingEnrollmentData?.name || user?.name || 'শিক্ষার্থী',
        studentPhone: senderNumber,
        studentEmail: pendingEnrollmentData?.email || user?.email || 'student@example.com',
        facebookUrl: pendingEnrollmentData?.facebook_url || user?.facebook_url || 'https://facebook.com',
        institution: pendingEnrollmentData?.institution || user?.institution || 'শিক্ষা প্রতিষ্ঠান',
        district: pendingEnrollmentData?.district || user?.district || 'ঢাকা',
        courseId: course.id,
        courseTitle: course.title,
        amount: course.price,
        paymentMethod: method,
        senderNumber,
        transactionId: cleanTrx,
        status: 'PENDING',
        createdAt: new Date().toLocaleDateString('bn-BD', {
          day: 'numeric',
          month: 'long',
          year: 'numeric',
        }) + `, ${new Date().toLocaleTimeString('bn-BD', { hour: '2-digit', minute: '2-digit' })}`,
      }

      const updatedList = saveEnrollment(newEnrollment)
      setEnrollments(updatedList)

      // Redirect to dashboard
      router.push('/dashboard')
    } catch (err: any) {
      setErrorMsg(err.message || 'পেমেন্ট সাবমিট করতে সমস্যা হয়েছে। অনুগ্রহ করে আবার চেষ্টা করুন।')
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <main className="mx-auto max-w-[760px] px-5 py-12 lg:px-8">
      {/* Intro Header */}
      <div className="mb-8">
        <div className="flex items-center justify-between gap-4 mb-4">
          <Link
            href={`/courses/${course.id}/enroll`}
            className="inline-flex min-h-7 items-center gap-1.5 py-1.5 text-xs text-slate-400 hover:text-white transition"
          >
            ← পূর্ববর্তী ধাপে ফিরে যান
          </Link>
          <div className="inline-flex items-center gap-2 rounded-full border border-[#b7f34a]/30 bg-[#b7f34a]/10 px-3 py-1 text-xs font-semibold text-[#b7f34a]">
            ধাপ ২ / ২
          </div>
        </div>
        <div className="text-center">
          <h1 className="font-display text-3xl font-black text-white sm:text-4xl">
            পেমেন্ট সম্পন্ন করুন
          </h1>
          <p className="mt-2 text-sm text-slate-400">
            {hasActiveQr
              ? 'নিচের QR কোড স্ক্যান করে অথবা নম্বরে Send Money করে ট্রানজেকশন আইডি সাবমিট করুন।'
              : 'নিচের নম্বরে Send Money করে ট্রানজেকশন আইডি সাবমিট করুন।'}
          </p>
        </div>
      </div>

      <div className="rounded-2xl border border-white/10 bg-[#0c1915] p-6 sm:p-8">
        {/* Course Fee Summary Pill */}
        <div className="flex items-center justify-between rounded-xl bg-white/[.03] p-4 border border-white/[.06]">
          <div>
            <span className="text-xs text-slate-400 block">নির্বাচিত কোর্স:</span>
            <strong className="text-white text-sm">{course.title} ({course.level})</strong>
          </div>
          <div className="text-right">
            <span className="text-xs text-slate-400 block">প্রদেয় ফি:</span>
            <strong className="font-display text-xl text-[#b7f34a]">{course.price}</strong>
          </div>
        </div>

        {/* Payment Method Selector */}
        <p className="field-label mt-6">পেমেন্ট মাধ্যম নির্বাচন করুন:</p>
        <div className="grid grid-cols-2 gap-3">
          <button
            type="button"
            onClick={() => setMethod('bKash')}
            className={`flex flex-col items-center justify-center rounded-xl border p-4 transition ${
              method === 'bKash'
                ? 'border-[#e2136e] bg-[#e2136e]/10 text-white shadow-[0_0_20px_rgba(226,19,110,.15)]'
                : 'border-white/10 bg-white/[.02] text-slate-400 hover:border-white/20'
            }`}
          >
            <span className="font-display text-xl font-black text-[#e2136e]">bKash (বিকাশ)</span>
            <span className="text-[11px] mt-1 text-slate-400">Personal / Send Money</span>
          </button>

          <button
            type="button"
            onClick={() => setMethod('Nagad')}
            className={`flex flex-col items-center justify-center rounded-xl border p-4 transition ${
              method === 'Nagad'
                ? 'border-[#f7941d] bg-[#f7941d]/10 text-white shadow-[0_0_20px_rgba(247,148,29,.15)]'
                : 'border-white/10 bg-white/[.02] text-slate-400 hover:border-white/20'
            }`}
          >
            <span className="font-display text-xl font-black text-[#f7941d]">Nagad (নগদ)</span>
            <span className="text-[11px] mt-1 text-slate-400">Personal / Send Money</span>
          </button>
        </div>

        {/* QR Code (Optional) & Account Box */}
        <div className="mt-6 rounded-2xl border border-dashed border-white/15 bg-white/[.02] p-6 text-center">
          {!isLoadingSettings && (
            <PaymentQrDisplay method={method} qrUrl={activeQrUrl} className="mb-4" />
          )}

          <div className="flex flex-wrap items-center justify-center gap-2">
            <span className="text-xs text-slate-400">{method} Send Money নম্বর:</span>
            {isLoadingSettings ? (
              <span className="inline-block h-5 w-32 rounded bg-white/10 animate-pulse" />
            ) : (
              <strong
                data-testid="payment-target-number"
                className="text-white text-base tracking-wider font-mono"
              >
                {formattedTargetNumber}
              </strong>
            )}
            <button
              onClick={handleCopy}
              type="button"
              disabled={isLoadingSettings}
              className="rounded-lg bg-white/10 px-2.5 py-1 text-xs font-semibold text-[#b7f34a] hover:bg-white/20 transition disabled:opacity-50"
            >
              {copied ? '✓ কপি হয়েছে' : 'কপি করুন'}
            </button>
          </div>

          <div className="mt-4 text-left rounded-xl bg-white/[.02] p-4 text-xs leading-6 text-slate-400 border border-white/[.05]">
            <strong className="text-white block mb-1">পেমেন্ট করার নিয়ম:</strong>
            ১. আপনার <strong>{method}</strong> অ্যাপে গিয়ে <strong>Send Money</strong> অপশন নির্বাচন করুন।<br />
            ২. ওপরের <strong>{isLoadingSettings ? '...' : formattedTargetNumber}</strong> নম্বরে <strong>{course.price}</strong> টাকা পাঠান।<br />
            ৩. পেমেন্ট সফল হলে প্রাপ্ত SMS থেকে <strong>Transaction ID (TrxID)</strong> কপি করে নিচে দিন।
          </div>
        </div>

        {/* Error Alert if any */}
        {errorMsg && (
          <div className="mt-5 rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-400">
            ⚠️ {errorMsg}
          </div>
        )}

        {/* Payment Verification Form */}
        <form onSubmit={handleSubmit} className="mt-6 space-y-4">
          <div>
            <label className="field-label">যে নম্বর থেকে টাকা পাঠিয়েছেন (Sender Mobile Number) *</label>
            <input
              required
              type="tel"
              value={senderNumber}
              onChange={(e) => setSenderNumber(e.target.value)}
              placeholder="01XXXXXXXXX"
              className="field"
            />
          </div>

          <div>
            <label className="field-label">ট্রানজেকশন আইডি (Transaction ID / TrxID) *</label>
            <input
              required
              type="text"
              value={transactionId}
              onChange={(e) => setTransactionId(e.target.value)}
              placeholder="যেমন: 8N7A2BCX1"
              className="field font-mono uppercase tracking-wider"
            />
            <small className="mt-1 block text-[11px] text-slate-400">
              * সঠিক ৮–১২ অক্ষরের TrxID লিখুন। ডুপ্লিকেট TrxID স্বয়ংক্রিয়ভাবে ব্লক করা হবে।
            </small>
          </div>

          <button
            type="submit"
            disabled={isSubmitting}
            className="primary-button mt-4 w-full justify-center !py-3 text-sm disabled:opacity-50"
          >
            {isSubmitting ? 'যাচাই ও সাবমিট হচ্ছে...' : 'পেমেন্ট সাবমিট করুন ও ড্যাশবোর্ডে যান ✓'}
          </button>
        </form>
      </div>
    </main>
  )
}
