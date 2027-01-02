import { useManagedHealth,usePageAuditReceipt,usePageHealthAction } from '../observability/pageHealthActions.js';
import { useState } from 'react';
import { useMaintenance } from '../../hooks/useMaintenance.js';
import { createPortal } from 'react-dom';
import AuditDetailModal from './AuditDetailModal.jsx';
import { auditGradeLabel, auditGradeTone } from '../../services/pageAuditGrading.js';
import { getGradeBadgeClassName, getGradeBadgeStyle } from './gradeBadgePlacement.js';
import './GradeBadge.css';
import './AuditDetailModal.css';

export default function GradeBadge({
  audit,
  label = 'Quality grade',
  position = 'top-right',
  compact = false,
  topOffset = null,
  rightOffset = null,
  zIndex = null,
  className = '',
  embedded = false,
}) {
  const [open, setOpen] = useState(false);
  const managedHealth = useManagedHealth();
  const maintenance = useMaintenance();
  const hasAudit = Boolean(audit?.gates?.length);
  usePageAuditReceipt(audit,!embedded);
  usePageHealthAction('quality-grade','Open page quality grade',()=>setOpen(true),!embedded&&hasAudit);
  const grade = auditGradeLabel(audit);
  const tone = auditGradeTone(audit);
  const badgeClassName = getGradeBadgeClassName({
    tone,
    position,
    compact,
    className,
  });
  const badgeStyle = getGradeBadgeStyle({
    topOffset,
    rightOffset,
    zIndex,
  });

  return (
    <>
      {maintenance && (!managedHealth || embedded || position === 'inline' || !hasAudit) && <button
        type="button"
        className={badgeClassName}
        style={badgeStyle}
        onClick={() => setOpen(true)}
        aria-label={label + ': ' + grade + '. Open audit details'}
        title={label + ': ' + grade}
        data-grade-badge={grade}
      >
        <span className="grade-badge__letter">{grade}</span>
      </button>}

      {/* On the page itself: a header with a blurred background would trap the dialog inside it. */}
      {open && createPortal(
        <AuditDetailModal
          audit={audit}
          onClose={() => setOpen(false)}
        />, document.body)}
    </>
  );
}
