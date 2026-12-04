'use client'

import { useState, useEffect } from 'react'
import Link from 'next/link'
import { INITIAL_COURSES, Course, toBengaliNumber } from '../data/mockData'
import { CourseCard } from './CourseCard'
import { CourseCardSkeleton } from './Skeleton'
import { Icon } from './Icon'
import { apiClient } from '../lib/apiClient'
import { useAuth } from '../context/AuthContext'

export function HeroCtaButtons() {
  const { user } = useAuth()

  return (
    <div className="mt-9 flex flex-wrap gap-3">
      <button
        onClick={() => document.getElementById('courses')?.scrollIntoView({ behavior: 'smooth' })}
        className="primary-button"
      >
        কোর্স দেখুন <Icon name="arrow" size={18} />
      </button>
      {user && (user.role === 'ADMIN' || user.role === 'SUPER_ADMIN') ? (
        <Link
          href="/admin"
          className="secondary-button !border-amber-400/40 !bg-amber-400/10 !text-amber-300 hover:!bg-amber-400/20"
        >
          <span className="grid size-6 place-items-center rounded-full bg-amber-400/20 text-amber-300">
            🛡️
          </span>
          অ্যাডমিন প্যানেল
        </Link>
      ) : (
        <Link href="/dashboard" className="secondary-button">
          <span className="grid size-6 place-items-center rounded-full bg-white/10">
            <Icon name="play" size={12} />
          </span>
          আমার ড্যাশবোর্ড
        </Link>
      )}
    </div>
  )
}

export function HeroStoryButton() {
  return (
    <button
      onClick={() => document.getElementById('about')?.scrollIntoView({ behavior: 'smooth' })}
      className="absolute bottom-7 left-7 flex items-center gap-3 rounded-xl border border-white/10 bg-[#07110e]/85 p-3 pr-5 text-left backdrop-blur transition hover:bg-[#07110e]"
    >
      <span className="grid size-11 place-items-center rounded-full bg-[#b7f34a] text-[#07110e]">
        <Icon name="play" />
      </span>
      <span>
        <small className="block text-[10px] text-slate-400">আমাদের গল্প</small>
        <strong className="text-sm text-white">১ মিনিটে দেখে নাও</strong>
      </span>
    </button>
  )
}

export function CoursesCatalogSection() {
  const [courses, setCourses] = useState<Course[]>(INITIAL_COURSES)
  const [isCoursesLoading, setIsCoursesLoading] = useState(false)
  const [filter, setFilter] = useState<'সব কোর্স' | 'SSC' | 'HSC'>('সব কোর্স')

  useEffect(() => {
    let mounted = true
    const loadCourses = async () => {
      try {
        setIsCoursesLoading(true)
        const res = await apiClient.getCourses()
        if (mounted && res.data?.courses && res.data.courses.length > 0) {
          const liveList: Course[] = res.data.courses.map((c: any) => ({
            id: c.id,
            title: c.title,
            subtitle: c.subtitle || '',
            level: c.level === 'SSC' || c.level === 'HSC' ? c.level : 'SSC',
            price: typeof c.price === 'number' ? `৳${toBengaliNumber(c.price)}` : c.price || '৳০',
            rawPrice: typeof c.price === 'number' ? c.price : 0,
            oldPrice:
              typeof c.oldPrice === 'number'
                ? `৳${toBengaliNumber(c.oldPrice)}`
                : c.oldPrice || '',
            subjects: c.subjects || [],
            features: c.services || c.features || [],
            description: c.description || c.subtitle || '',
            accent: c.accent || '#b7f34a',
            thumbnailUrl: c.thumbnailUrl || null,
            isActive: c.isActive !== false,
          }))
          setCourses(liveList)
        }
      } catch {
        // Fallback safely to initial courses
      } finally {
        if (mounted) setIsCoursesLoading(false)
      }
    }
    loadCourses()
    return () => {
      mounted = false
    }
  }, [])

  const shown = filter === 'সব কোর্স' ? courses : courses.filter((c) => c.level === filter)

  return (
    <section id="courses" className="border-t border-white/[.06] py-24">
      <div className="mx-auto max-w-[1240px] px-5 lg:px-8">
        <div className="flex flex-col justify-between gap-6 sm:flex-row sm:items-end">
          <div>
            <p className="section-kicker">তোমার ক্লাস, তোমার কোর্স</p>
            <h2 className="section-title">সঠিক প্রস্তুতি শুরু হোক এখানে</h2>
          </div>
          <div className="flex w-fit rounded-xl border border-white/[.08] bg-[#0c1915] p-1.5">
            {(['সব কোর্স', 'SSC', 'HSC'] as const).map((item) => (
              <button
                key={item}
                onClick={() => setFilter(item)}
                className={`rounded-lg px-5 py-2 text-xs font-bold transition ${
                  filter === item ? 'bg-[#b7f34a] text-[#07110e]' : 'text-slate-400 hover:text-white'
                }`}
              >
                {item}
              </button>
            ))}
          </div>
        </div>

        <div className="mt-10 grid gap-6 md:grid-cols-2 lg:grid-cols-3">
          {isCoursesLoading && courses.length === 0
            ? [1, 2, 3].map((n) => <CourseCardSkeleton key={n} />)
            : shown.map((course) => <CourseCard key={course.id} course={course} />)}
        </div>
      </div>
    </section>
  )
}
