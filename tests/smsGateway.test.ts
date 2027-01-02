import test from "node:test"
import assert from "node:assert/strict"
import {
  buildParentAbsentMessage,
  buildParentResultMessage,
  buildSmsHref,
  maskApiKey,
  normalizeIndianPhone,
  sendTextBeeSms,
} from "../lib/smsGateway"

test("normalizeIndianPhone normalizes 10-digit, 0-prefix, 91-prefix, and E.164 numbers", () => {
  assert.equal(normalizeIndianPhone("9876543210"), "+919876543210")
  assert.equal(normalizeIndianPhone("09876543210"), "+919876543210")
  assert.equal(normalizeIndianPhone("91 98765-43210"), "+919876543210")
  assert.equal(normalizeIndianPhone("+919876543210"), "+919876543210")
  assert.equal(normalizeIndianPhone("+12015550123"), "+12015550123")
  assert.equal(normalizeIndianPhone("12345"), null)
  assert.equal(normalizeIndianPhone(""), null)
  assert.equal(normalizeIndianPhone("5123456789"), null)
})

test("maskApiKey hides secret prefix and keeps only last 4 chars", () => {
  assert.equal(maskApiKey(""), "")
  assert.equal(maskApiKey("abc"), "••••")
  assert.equal(maskApiKey("tb_secret_key_9f2a"), "••••9f2a")
})

test("message builders include student name, exam title, and result/absent details", () => {
  const presentMsg = buildParentResultMessage({
    studentName: "Aarav Sharma",
    examTitle: "MHT CET Mock 1",
    score: 162,
    maxScore: 200,
    percentage: 81,
    passed: true,
  })
  assert.match(presentMsg, /Aarav Sharma/)
  assert.match(presentMsg, /162\/200/)
  assert.match(presentMsg, /81%/)
  assert.match(presentMsg, /PASS/)
  assert.match(presentMsg, /MHT CET Mock 1/)

  const absentMsg = buildParentAbsentMessage({
    studentName: "Diya Patel",
    examTitle: "NEET Unit Test",
  })
  assert.match(absentMsg, /Diya Patel/)
  assert.match(absentMsg, /NEET Unit Test/)
  assert.match(absentMsg, /did not attempt/i)

  const href = buildSmsHref("9876543210", absentMsg)
  assert.ok(href.startsWith("sms:+919876543210?body="))
})

test("sendTextBeeSms calls TextBee endpoint with x-api-key, recipients, optional deviceId/simSlotIndex", async () => {
  let capturedUrl = ""
  let capturedInit: RequestInit | undefined
  const mockFetch = (async (url: string | URL | Request, init?: RequestInit) => {
    capturedUrl = String(url)
    capturedInit = init
    return new Response(JSON.stringify({ data: { _id: "batch-123" } }), { status: 200 })
  }) as typeof fetch

  const res = await sendTextBeeSms({
    apiKey: "tb_test_key_1234",
    deviceId: "dev_99",
    simSlotIndex: 1,
    recipient: "9876543210",
    message: "Test message",
    fetchImpl: mockFetch,
  })

  assert.equal(res.ok, true)
  assert.equal(res.providerMessageId, "batch-123")
  assert.equal(capturedUrl, "https://api.textbee.dev/api/v1/gateway/send-sms")
  assert.equal((capturedInit?.headers as Record<string, string>)["x-api-key"], "tb_test_key_1234")
  assert.deepEqual(JSON.parse(String(capturedInit?.body)), {
    recipients: ["+919876543210"],
    message: "Test message",
    deviceId: "dev_99",
    simSlotIndex: 1,
  })
})

test("sendTextBeeSms surfaces HTTP errors and rejects invalid numbers without calling fetch", async () => {
  let called = false
  const neverFetch = (async () => {
    called = true
    return new Response("{}", { status: 200 })
  }) as typeof fetch

  const badNum = await sendTextBeeSms({
    apiKey: "tb_key",
    recipient: "123",
    message: "hi",
    fetchImpl: neverFetch,
  })
  assert.equal(badNum.ok, false)
  assert.equal(called, false)

  const failFetch = (async () =>
    new Response(JSON.stringify({ error: "Invalid API key" }), { status: 401 })) as typeof fetch
  const badAuth = await sendTextBeeSms({
    apiKey: "bad",
    recipient: "9876543210",
    message: "hi",
    fetchImpl: failFetch,
  })
  assert.equal(badAuth.ok, false)
  assert.match(badAuth.error || "", /Invalid API key/i)
})

