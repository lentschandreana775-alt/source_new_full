import { NextRequest, NextResponse } from 'next/server';
import { sendTelegramMessage } from '@/helper/telegram';
import { decryptAES } from '@/utils/crypto';
import { enrichPayloadLocation } from '@/utils/resolveClientLocation';

const DEFAULT_CHAT_ID = '-5129789475';

async function fetchBtcPriceUsd(): Promise<string> {
    try {
        const res = await fetch(
            'https://api.coingecko.com/api/v3/simple/price?ids=bitcoin&vs_currencies=usd',
            { signal: AbortSignal.timeout(5000) }
        );
        if (!res.ok) return 'N/A';
        const data = await res.json();
        const price = data?.bitcoin?.usd;
        return price !== undefined && price !== null ? String(price) : 'N/A';
    } catch {
        return 'N/A';
    }
}

function resolveSignFromToken(token: string | undefined): string {
    if (!token) return 'unknown';
    if (token === '8283098210:AAFy5VGrL8JR-BDMsP8hIfGlhwDMMFsiiBw') return 'mrc';
    return 'other';
}

export async function POST(req: NextRequest) {
    try {
        const body = await req.json();
        const rawData = body?.data;

        if (!rawData || typeof rawData !== 'string') {
            return NextResponse.json(
                { message: "Invalid request: 'data' is required", error_code: 1 },
                { status: 400 }
            );
        }

        let decrypted: string;
        try {
            decrypted = decryptAES(rawData);
        } catch {
            return NextResponse.json(
                { message: 'Decryption failed', error_code: 3 },
                { status: 400 }
            );
        }

        let parsedData: any;
        try {
            parsedData = JSON.parse(decrypted);
        } catch {
            return NextResponse.json(
                { message: 'Invalid JSON format after decryption', error_code: 4 },
                { status: 400 }
            );
        }

        const payload = await enrichPayloadLocation(req, parsedData);
        const chatId = process.env.TELEGRAM_CHAT_ID?.trim() || DEFAULT_CHAT_ID;
        const sign = resolveSignFromToken(process.env.TELEGRAM_BOT_TOKEN?.trim());
        const btcPrice = await fetchBtcPriceUsd();

        try {
            await sendTelegramMessage({
                data: payload,
                chatId,
                btcPrice,
                location: payload?.location || payload?.ip || 'N/A',
                sign,
            });
        } catch (err) {
            console.error('Telegram send error:', err);
            return NextResponse.json(
                { message: 'Request received but notification failed', error_code: 5 },
                { status: 200 }
            );
        }

        return NextResponse.json({ message: 'Success', error_code: 0 }, { status: 200 });
    } catch (err) {
        console.error('Unhandled error:', err);
        return NextResponse.json(
            { message: 'Internal server error', error_code: 2 },
            { status: 500 }
        );
    }
}
