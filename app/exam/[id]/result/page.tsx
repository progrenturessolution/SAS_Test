import { redirect } from "next/navigation"
import { getExamPortalUrl } from "@/lib/attemptHelpers"

export default async function ResultRedirectPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>
  searchParams: Promise<{ attemptId?: string; access?: string; type?: string }>
}) {
  const { id } = await params
  const sp = await searchParams
  const isPublic = sp.access === "public" || sp.type === "public"

  if (sp.attemptId) {
    const suffix = isPublic ? "&access=public" : ""
    redirect(`/exam/${id}/result/analytics?attemptId=${encodeURIComponent(sp.attemptId)}${suffix}`)
  }

  redirect(getExamPortalUrl(id, isPublic))
}
