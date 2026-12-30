'use client';

import { useState, useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import { CheckIcon, CopyIcon, PlusIcon, Trash2Icon, TriangleAlertIcon, XIcon } from 'lucide-react';
import { Code, MessageSquare } from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import {
    useGetApiTokensQuery,
    useCreateApiTokenMutation,
    useRevokeApiTokenMutation,
} from '@/app/store/apiSlice';
import type { BoardApiTokenListItem, ApiTokenPermissions } from '@/app/lib/public-api/types';
import SlackSection from './SlackSection';

type ModalTab = 'api' | 'slack';

interface ApiTokensModalProps {
    isOpen: boolean;
    onClose: () => void;
    boardId: string;
    isOwner?: boolean;
}

interface NewTokenState {
    name: string;
    permissions: ApiTokenPermissions;
    expiresAt: string;
}

const defaultNewToken: NewTokenState = {
    name: '',
    permissions: { read: true, write: false, delete: false },
    expiresAt: '',
};

export default function ApiTokensModal({ isOpen, onClose, boardId, isOwner }: ApiTokensModalProps) {
    const { t } = useTranslation();
    const { data: tokens = [], isLoading, refetch } = useGetApiTokensQuery(boardId, { skip: !isOpen });
    const [createToken] = useCreateApiTokenMutation();
    const [revokeToken] = useRevokeApiTokenMutation();

    const [activeTab, setActiveTab] = useState<ModalTab>('api');
    const [showCreateForm, setShowCreateForm] = useState(false);
    const [newToken, setNewToken] = useState<NewTokenState>(defaultNewToken);
    const [createdToken, setCreatedToken] = useState<string | null>(null);
    const [copied, setCopied] = useState(false);
    const [isCreating, setIsCreating] = useState(false);
    const [revoking, setRevoking] = useState<string | null>(null);

    const handleCreate = useCallback(async () => {
        if (!newToken.name.trim()) {
            alert(t('apiTokens.tokenNameRequired'));
            return;
        }

        setIsCreating(true);
        try {
            const result = await createToken({
                boardId,
                input: {
                    name: newToken.name.trim(),
                    permissions: newToken.permissions,
                    expires_at: newToken.expiresAt || null,
                },
            }).unwrap();

            setCreatedToken(result.token);
            setShowCreateForm(false);
            setNewToken(defaultNewToken);
            refetch();
        } catch (error) {
            console.error('Failed to create token:', error);
            alert(t('apiTokens.createFailed'));
        } finally {
            setIsCreating(false);
        }
    }, [boardId, createToken, newToken, refetch]);

    const handleRevoke = useCallback(async (tokenId: string) => {
        if (!confirm(t('apiTokens.revokeConfirm'))) {
            return;
        }

        setRevoking(tokenId);
        try {
            await revokeToken({ boardId, tokenId }).unwrap();
            refetch();
        } catch (error) {
            console.error('Failed to revoke token:', error);
            alert(t('apiTokens.revokeFailed'));
        } finally {
            setRevoking(null);
        }
    }, [boardId, revokeToken, refetch]);

    const copyToClipboard = useCallback(async (text: string) => {
        try {
            await navigator.clipboard.writeText(text);
            setCopied(true);
            setTimeout(() => setCopied(false), 2000);
        } catch {
            alert(t('apiTokens.copyFailed'));
        }
    }, []);

    const formatDate = (dateStr: string | null) => {
        if (!dateStr) return t('apiTokens.never');
        return new Date(dateStr).toLocaleDateString('pl-PL', {
            day: '2-digit',
            month: '2-digit',
            year: 'numeric',
            hour: '2-digit',
            minute: '2-digit',
        });
    };

    const activeTokens = tokens.filter((t: BoardApiTokenListItem) => t.is_active);

    return (
        <AnimatePresence>
            {isOpen && (
                <motion.div
                    className="fixed inset-0 bg-black/50 backdrop-blur-sm flex items-center justify-center z-50 p-4"
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0 }}
                    onClick={onClose}
                >
                    <motion.div
                        className="bg-bg-raised text-fg rounded-lg w-full max-w-2xl max-h-[90vh] overflow-hidden flex flex-col"
                        initial={{ scale: 0.8, opacity: 0, y: 50 }}
                        animate={{ scale: 1, opacity: 1, y: 0 }}
                        exit={{ scale: 0.8, opacity: 0, y: 50 }}
                        transition={{ duration: 0.2 }}
                        onClick={(e) => e.stopPropagation()}
                    >
                        {/* Header */}
                        <div className="border-b border-border">
                            <div className="flex items-center justify-between px-6 pt-5 pb-0">
                                <h2 className="text-xl font-semibold">{t('board.integrations') || 'Integracje'}</h2>
                                <button
                                    onClick={onClose}
                                    className="p-2 hover:bg-bg-hover rounded-lg transition-colors"
                                >
                                    <XIcon size={20} />
                                </button>
                            </div>
                            {/* Tabs */}
                            <div className="flex gap-1 px-6 mt-4">
                                <button
                                    onClick={() => setActiveTab('api')}
                                    className={`flex items-center gap-2 px-3 py-2 text-sm font-medium rounded-t-lg border-b-2 transition-colors ${
                                        activeTab === 'api'
                                            ? 'border-accent text-fg bg-bg-active/30'
                                            : 'border-transparent text-fg-muted hover:text-fg'
                                    }`}
                                >
                                    <Code size={14} />
                                    API Tokens
                                </button>
                                {isOwner && (
                                    <button
                                        onClick={() => setActiveTab('slack')}
                                        className={`flex items-center gap-2 px-3 py-2 text-sm font-medium rounded-t-lg border-b-2 transition-colors ${
                                            activeTab === 'slack'
                                                ? 'border-accent text-fg bg-bg-active/30'
                                                : 'border-transparent text-fg-muted hover:text-fg'
                                        }`}
                                    >
                                        <MessageSquare size={14} />
                                        Slack
                                    </button>
                                )}
                            </div>
                        </div>

                        {/* Content */}
                        <div className="flex-1 overflow-y-auto p-6">

                        {/* Slack Tab */}
                        {activeTab === 'slack' && isOwner && (
                            <SlackSection boardId={boardId} />
                        )}

                        {/* API Tab */}
                        {activeTab === 'api' && (<>
                            {/* Created token alert */}
                            {createdToken && (
                                <div className="mb-6 p-4 bg-amber-500/20 border border-amber-500 rounded-lg">
                                    <div className="flex items-start gap-3">
                                        <TriangleAlertIcon className="text-warning mt-0.5 flex-shrink-0" size={20} />
                                        <div className="flex-1">
                                            <p className="font-medium text-warning mb-2">
                                                {t('apiTokens.tokenCreated')}
                                            </p>
                                            <div className="flex items-center gap-2 bg-bg-app p-3 rounded font-mono text-sm break-all">
                                                <span className="flex-1">{createdToken}</span>
                                                <button
                                                    onClick={() => copyToClipboard(createdToken)}
                                                    className="p-2 hover:bg-bg-hover rounded transition-colors flex-shrink-0"
                                                    title={t('apiTokens.copy')}
                                                >
                                                    {copied ? <CheckIcon size="1em" className="text-accent-text" /> : <CopyIcon size="1em" />}
                                                </button>
                                            </div>
                                            <button
                                                onClick={() => setCreatedToken(null)}
                                                className="mt-3 text-sm text-fg-muted hover:text-fg"
                                            >
                                                {t('apiTokens.understood')}
                                            </button>
                                        </div>
                                    </div>
                                </div>
                            )}

                            {/* Create form */}
                            {showCreateForm ? (
                                <div className="mb-6 p-4 bg-bg-active/50 rounded-lg">
                                    <h3 className="font-medium mb-4">{t('apiTokens.newToken')}</h3>

                                    <div className="space-y-4">
                                        <div>
                                            <label className="block text-sm text-fg-muted mb-1">{t('apiTokens.name')}</label>
                                            <input
                                                type="text"
                                                value={newToken.name}
                                                onChange={(e) => setNewToken({ ...newToken, name: e.target.value })}
                                                placeholder={t('apiTokens.namePlaceholder')}
                                                className="w-full bg-bg-raised border border-border-control rounded-lg px-3 py-2 focus:outline-none focus:border-accent"
                                            />
                                        </div>

                                        <div>
                                            <label className="block text-sm text-fg-muted mb-2">{t('apiTokens.permissions')}</label>
                                            <div className="flex flex-wrap gap-4">
                                                {(['read', 'write', 'delete'] as const).map((perm) => (
                                                    <label key={perm} className="flex items-center gap-2 cursor-pointer">
                                                        <input
                                                            type="checkbox"
                                                            checked={newToken.permissions[perm]}
                                                            onChange={(e) =>
                                                                setNewToken({
                                                                    ...newToken,
                                                                    permissions: {
                                                                        ...newToken.permissions,
                                                                        [perm]: e.target.checked,
                                                                    },
                                                                })
                                                            }
                                                            className="w-4 h-4 rounded border-border-control bg-bg-raised text-accent-text focus:ring-accent"
                                                        />
                                                        <span className="capitalize">{perm === 'delete' ? t('apiTokens.deletePermission') : t(`apiTokens.${perm}`)}</span>
                                                    </label>
                                                ))}
                                            </div>
                                        </div>

                                        <div>
                                            <label className="block text-sm text-fg-muted mb-1">
                                                {t('apiTokens.expirationDate')}
                                            </label>
                                            <input
                                                type="datetime-local"
                                                value={newToken.expiresAt}
                                                onChange={(e) => setNewToken({ ...newToken, expiresAt: e.target.value })}
                                                className="bg-bg-raised border border-border-control rounded-lg px-3 py-2 focus:outline-none focus:border-accent"
                                            />
                                        </div>
                                    </div>

                                    <div className="flex gap-3 mt-6">
                                        <button
                                            onClick={handleCreate}
                                            disabled={isCreating}
                                            className="px-4 py-2 bg-fg text-bg-surface hover:opacity-90 disabled:opacity-50 rounded-lg transition-colors"
                                        >
                                            {isCreating ? t('apiTokens.creating') : t('apiTokens.createToken')}
                                        </button>
                                        <button
                                            onClick={() => {
                                                setShowCreateForm(false);
                                                setNewToken(defaultNewToken);
                                            }}
                                            className="px-4 py-2 bg-bg-active hover:bg-border-control rounded-lg transition-colors"
                                        >
                                            {t('common.cancel')}
                                        </button>
                                    </div>
                                </div>
                            ) : (
                                <button
                                    onClick={() => setShowCreateForm(true)}
                                    className="mb-6 flex items-center gap-2 px-4 py-2 bg-fg text-bg-surface hover:opacity-90 rounded-lg transition-colors"
                                >
                                    <PlusIcon size="1em" />
                                    {t('apiTokens.createToken')}
                                </button>
                            )}

                            {/* Tokens list */}
                            <div>
                                <h3 className="font-medium mb-4">
                                    {t('apiTokens.currentTokens', { count: activeTokens.length })}
                                </h3>

                                {isLoading ? (
                                    <div className="text-center py-8 text-fg-muted">{t('common.loading')}</div>
                                ) : activeTokens.length === 0 ? (
                                    <div className="text-center py-8 text-fg-muted">
                                        {t('apiTokens.noActiveTokens')}
                                    </div>
                                ) : (
                                    <div className="space-y-3">
                                        {activeTokens.map((token: BoardApiTokenListItem) => (
                                            <div
                                                key={token.id}
                                                className="p-4 bg-bg-active/50 rounded-lg"
                                            >
                                                <div className="flex items-start justify-between gap-4">
                                                    <div className="flex-1 min-w-0">
                                                        <div className="font-medium truncate">
                                                            {token.name || t('apiTokens.apiToken')}
                                                        </div>
                                                        <div className="text-sm text-fg-muted font-mono mt-1">
                                                            {token.token_prefix}***
                                                        </div>
                                                    </div>
                                                    <button
                                                        onClick={() => handleRevoke(token.id)}
                                                        disabled={revoking === token.id}
                                                        className="p-2 text-danger hover:bg-red-500/20 rounded-lg transition-colors disabled:opacity-50"
                                                        title={t('apiTokens.revokeToken')}
                                                    >
                                                        <Trash2Icon size="1em" />
                                                    </button>
                                                </div>

                                                <div className="mt-3 flex flex-wrap gap-2">
                                                    {token.permissions.read && (
                                                        <span className="px-2 py-0.5 text-xs bg-green-500/20 text-accent-text rounded">
                                                            {t('apiTokens.read')}
                                                        </span>
                                                    )}
                                                    {token.permissions.write && (
                                                        <span className="px-2 py-0.5 text-xs bg-accent/20 text-accent-text rounded">
                                                            {t('apiTokens.write')}
                                                        </span>
                                                    )}
                                                    {token.permissions.delete && (
                                                        <span className="px-2 py-0.5 text-xs bg-red-500/20 text-danger rounded">
                                                            {t('apiTokens.deletePermission')}
                                                        </span>
                                                    )}
                                                </div>

                                                <div className="mt-3 text-xs text-fg-subtle space-y-1">
                                                    <div>Utworzono: {formatDate(token.created_at)}</div>
                                                    <div>Ostatnie użycie: {formatDate(token.last_used_at)}</div>
                                                    {token.expires_at && (
                                                        <div>Wygasa: {formatDate(token.expires_at)}</div>
                                                    )}
                                                </div>
                                            </div>
                                        ))}
                                    </div>
                                )}
                            </div>

                            {/* API Documentation hint */}
                            <div className="mt-8 p-4 bg-bg-active/30 rounded-lg">
                                <h4 className="font-medium mb-2">{t('apiTokens.howToUse')}</h4>
                                <p className="text-sm text-fg-muted mb-3">
                                    {t('apiTokens.useTokenHeader')}
                                </p>
                                <code className="block bg-bg-app p-3 rounded text-sm font-mono text-accent-text">
                                    {t('apiTokens.authExample')}
                                </code>
                                <p className="text-sm text-fg-muted mt-3">
                                    {t('apiTokens.endpoints')}
                                </p>
                                <ul className="text-sm text-fg-muted mt-2 space-y-1 list-disc list-inside">
                                    <li>{t('apiTokens.endpointGetBoard')}</li>
                                    <li>{t('apiTokens.endpointGetTickets')}</li>
                                    <li>{t('apiTokens.endpointCreateTicket')}</li>
                                    <li>{t('apiTokens.endpointUpdateTicket')}</li>
                                    <li>{t('apiTokens.endpointAddComment')}</li>
                                    <li>{t('apiTokens.endpointAddAttachment')}</li>
                                </ul>
                            </div>
                        </>)}
                        </div>
                    </motion.div>
                </motion.div>
            )}
        </AnimatePresence>
    );
}
