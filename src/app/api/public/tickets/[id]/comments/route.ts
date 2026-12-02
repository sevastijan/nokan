/**
 * POST /api/public/tickets/[id]/comments
 * Add a comment to a ticket
 * Requires: write permission
 */

import { NextRequest } from 'next/server';
import { getSupabaseAdmin } from '@/app/lib/supabase';
import { authenticatePublicApi, successResponse } from '@/app/lib/public-api/auth-middleware';
import { notifySlackSafely } from '@/app/lib/slack/sendSlackNotification';
import type { PublicComment, PublicApiResponse, CreateCommentInput } from '@/app/lib/public-api/types';

interface RouteParams {
    params: Promise<{ id: string }>;
}

/**
 * GET /api/public/tickets/[id]/comments
 * List comments for a ticket
 */
export async function GET(request: NextRequest, { params }: RouteParams) {
    const auth = await authenticatePublicApi(request, 'read');
    if (!auth.success) {
        return auth.error;
    }

    const { context, headers } = auth;
    const { id: ticketId } = await params;
    const supabase = getSupabaseAdmin();

    // Verify ticket belongs to board
    const { data: ticket, error: ticketError } = await supabase
        .from('tasks')
        .select('id')
        .eq('id', ticketId)
        .eq('board_id', context.boardId)
        .single();

    if (ticketError || !ticket) {
        return successResponse({ error: 'Ticket not found' }, headers, 404);
    }

    // Fetch comments
    const { data: comments, error } = await supabase
        .from('task_comments')
        .select(`
            id, content, created_at, source, author_email,
            users(name)
        `)
        .eq('task_id', ticketId)
        .is('parent_id', null) // Top-level comments only
        .order('created_at', { ascending: false });

    if (error) {
        console.error('Error fetching comments:', error);
        return successResponse({ error: 'Failed to fetch comments' }, headers, 500);
    }

    interface RawComment {
        id: string;
        content: string;
        created_at: string;
        source?: string;
        author_email?: string;
        users: { name: string } | { name: string }[] | null;
    }

    const mappedComments: PublicComment[] = (comments || []).map((c: RawComment) => {
        let authorName: string | undefined;
        // For API comments, use author_email
        if (c.source === 'api' && c.author_email) {
            authorName = c.author_email;
        } else if (c.users) {
            if (Array.isArray(c.users)) {
                authorName = c.users[0]?.name;
            } else {
                authorName = c.users.name;
            }
        }
        return {
            id: c.id,
            content: c.content,
            created_at: c.created_at,
            author: authorName ? { name: authorName } : undefined,
        };
    });

    const response: PublicApiResponse<PublicComment[]> = {
        data: mappedComments,
    };

    return successResponse(response, headers);
}

/**
 * POST /api/public/tickets/[id]/comments
 * Add a comment to a ticket
 */
export async function POST(request: NextRequest, { params }: RouteParams) {
    const auth = await authenticatePublicApi(request, 'write');
    if (!auth.success) {
        return auth.error;
    }

    const { context, headers } = auth;
    const { id: ticketId } = await params;

    // Parse request body
    let body: CreateCommentInput;
    try {
        body = await request.json();
    } catch {
        return successResponse({ error: 'Invalid JSON body' }, headers, 400);
    }

    const { content, author_email } = body;

    // Validation
    if (!content || typeof content !== 'string' || content.trim().length === 0) {
        return successResponse({ error: 'content is required and must be non-empty string' }, headers, 400);
    }

    if (!author_email || typeof author_email !== 'string' || author_email.trim().length === 0) {
        return successResponse({ error: 'author_email is required for API comments' }, headers, 400);
    }

    const supabase = getSupabaseAdmin();

    // Verify ticket belongs to board
    const { data: ticket, error: ticketError } = await supabase
        .from('tasks')
        .select('id, title')
        .eq('id', ticketId)
        .eq('board_id', context.boardId)
        .single();

    if (ticketError || !ticket) {
        return successResponse({ error: 'Ticket not found' }, headers, 404);
    }

    // Create comment with source='api' and author_email
    const { data: comment, error } = await supabase
        .from('task_comments')
        .insert({
            task_id: ticketId,
            content: content.trim(),
            user_id: null, // No user for API comments
            source: 'api', // Mark as API comment
            author_email: author_email.trim(), // Store author email
        })
        .select('id, content, created_at, source, author_email')
        .single();

    if (error) {
        console.error('Error creating comment:', error);
        return successResponse({
            error: 'Failed to create comment',
            details: process.env.NODE_ENV === 'development' ? error.message : undefined
        }, headers, 500);
    }

    await notifySlackSafely(supabase, {
        boardId: context.boardId,
        taskId: ticketId,
        taskTitle: ticket.title,
        changeType: 'comment',
        changedBy: comment.author_email || 'API',
        details: comment.content,
    });

    const response: PublicApiResponse<PublicComment> = {
        data: {
            id: comment.id,
            content: comment.content,
            created_at: comment.created_at,
            author: comment.author_email ? { name: comment.author_email } : undefined,
        },
    };

    return successResponse(response, headers, 201);
}
