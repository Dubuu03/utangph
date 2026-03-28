import { TrendingUp, ArrowRightLeft, CreditCard, BarChart3, CheckCircle, X, List } from 'lucide-react'
import { useMemo, useState } from 'react'

function ExpenseList({ expenses, members, payments = [], groupId, onRefresh }) {
  const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:3000/api'
  const [selectionModal, setSelectionModal] = useState(null)
  const [paymentModal, setPaymentModal] = useState(null)
  const [transactionsModal, setTransactionsModal] = useState(null)
  const [processing, setProcessing] = useState(false)
  const [customAmount, setCustomAmount] = useState('')

  // Helper function to check if a payment has been made
  const getPaymentStatus = (expense, memberId) => {
    if (!expense.payments || !Array.isArray(expense.payments)) {
      return false
    }

    const payment = expense.payments.find(p => {
      if (!p || !p.memberId) return false
      const paymentMemberId = typeof p.memberId === 'object' && p.memberId !== null ? p.memberId._id : p.memberId
      return paymentMemberId === memberId
    })

    return payment ? payment.paid : false
  }

  // Create a matrix showing who owes whom - memoize for performance
  const { balances, matrix } = useMemo(() => {
    const balances = {}

    // Initialize balances
    members.filter(member => member != null).forEach(member => {
      balances[member._id] = { name: member.name, balance: 0 }
    })

    // Calculate balances from expenses, considering payments
    expenses.forEach(expense => {
      if (!expense.splitWith || expense.splitWith.length === 0) return
      const sharePerPerson = expense.amount / expense.splitWith.length
      const paidById = typeof expense.paidBy === 'object' ? expense.paidBy._id : expense.paidBy

      // Person who paid gets credited
      if (balances[paidById]) {
        balances[paidById].balance += expense.amount
      }

      // People who split the expense get debited
      expense.splitWith.forEach(member => {
        if (!member) return
        const memberId = typeof member === 'object' ? member._id : member
        if (balances[memberId]) {
          balances[memberId].balance -= sharePerPerson
        }
      })
    })

    // Create matrix showing who owes whom
    const matrix = {}
    members.filter(member => member != null).forEach(fromMember => {
      matrix[fromMember._id] = {}
      members.filter(member => member != null).forEach(toMember => {
        matrix[fromMember._id][toMember._id] = 0
      })
    })

    // Calculate who owes whom from expenses, EXCLUDING paid amounts
    expenses.forEach(expense => {
      if (!expense.splitWith || expense.splitWith.length === 0) return
      const sharePerPerson = expense.amount / expense.splitWith.length
      const paidById = typeof expense.paidBy === 'object' ? expense.paidBy._id : expense.paidBy

      expense.splitWith.forEach(member => {
        if (!member) return
        const memberId = typeof member === 'object' ? member._id : member

        // Only add to debt if:
        // 1. Not the payer
        // 2. Payment hasn't been marked as complete
        if (memberId !== paidById && matrix[memberId] && matrix[memberId][paidById] !== undefined) {
          const isPaid = getPaymentStatus(expense, memberId)

          // If not paid, add to debt
          if (!isPaid) {
            matrix[memberId][paidById] += sharePerPerson
          }
        }
      })
    })

    // Subtract custom partial payments from matrix
    payments.forEach(payment => {
      const fromId = typeof payment.fromId === 'object' ? payment.fromId._id : payment.fromId
      const toId = typeof payment.toId === 'object' ? payment.toId._id : payment.toId
      if (matrix[fromId] && matrix[fromId][toId] !== undefined) {
        matrix[fromId][toId] = Math.max(0, matrix[fromId][toId] - payment.amount)
      }
    })

    return { balances, matrix }
  }, [expenses, members, payments])

  const handlePayClick = (fromMemberId, toMemberId, amount, fromName, toName) => {
    setPaymentModal({
      fromId: fromMemberId,
      toId: toMemberId,
      amount: amount,
      fromName: fromName,
      toName: toName,
      groupId
    })
    setCustomAmount('')
  }

  const getTransactionsBetween = (fromMemberId, toMemberId) => {
    // Find all expenses where toMember paid and fromMember is in splitWith (fromMember owes toMember)
    const fromOwesToTransactions = expenses.filter(expense => {
      const paidById = typeof expense.paidBy === 'object' ? expense.paidBy._id : expense.paidBy
      if (paidById !== toMemberId) return false

      return expense.splitWith.some(member => {
        const memberId = typeof member === 'object' ? member._id : member
        return memberId === fromMemberId && !getPaymentStatus(expense, memberId)
      })
    }).map(expense => {
      const sharePerPerson = expense.amount / expense.splitWith.length
      return {
        ...expense,
        shareAmount: sharePerPerson,
        direction: 'owes' // fromMember owes toMember
      }
    })

    // Find all expenses where fromMember paid and toMember is in splitWith (toMember owes fromMember)
    const toOwesFromTransactions = expenses.filter(expense => {
      const paidById = typeof expense.paidBy === 'object' ? expense.paidBy._id : expense.paidBy
      if (paidById !== fromMemberId) return false

      return expense.splitWith.some(member => {
        const memberId = typeof member === 'object' ? member._id : member
        return memberId === toMemberId && !getPaymentStatus(expense, memberId)
      })
    }).map(expense => {
      const sharePerPerson = expense.amount / expense.splitWith.length
      return {
        ...expense,
        shareAmount: sharePerPerson,
        direction: 'receives' // fromMember receives from toMember
      }
    })

    return {
      fromOwesTo: fromOwesToTransactions,
      toOwesFrom: toOwesFromTransactions,
      totalOwed: fromOwesToTransactions.reduce((sum, exp) => sum + exp.shareAmount, 0),
      totalReceives: toOwesFromTransactions.reduce((sum, exp) => sum + exp.shareAmount, 0)
    }
  }

  const handleMarkAsPaid = async () => {
    if (!paymentModal) return

    setProcessing(true)
    try {
      const parsedCustom = customAmount && !isNaN(parseFloat(customAmount)) ? parseFloat(customAmount) : null

      if (parsedCustom !== null) {
        // Post the new custom payment
        const res = await fetch(`${API_URL}/payments`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            groupId: paymentModal.groupId,
            fromId: paymentModal.fromId,
            toId: paymentModal.toId,
            amount: parsedCustom
          })
        })
        if (!res.ok) {
          const err = await res.json().catch(() => ({}))
          throw new Error(err.message || 'Failed to record payment')
        }
        const newPayment = await res.json()

        // Get all existing custom payments fromId→toId (before this one)
        const existingCustom = payments.filter(p => {
          const pFrom = typeof p.fromId === 'object' ? p.fromId._id : p.fromId
          const pTo = typeof p.toId === 'object' ? p.toId._id : p.toId
          return pFrom === paymentModal.fromId && pTo === paymentModal.toId
        })
        const totalCustom = existingCustom.reduce((s, p) => s + p.amount, 0) + parsedCustom

        // Get unpaid expense shares fromId owes toId, sorted by share ASC
        const unpaidExpenses = expenses.filter(expense => {
          const paidById = typeof expense.paidBy === 'object' ? expense.paidBy._id : expense.paidBy
          if (paidById !== paymentModal.toId) return false
          return expense.splitWith.some(member => {
            const memberId = typeof member === 'object' ? member._id : member
            return memberId === paymentModal.fromId && !getPaymentStatus(expense, memberId)
          })
        })
        const getShare = (e) => e.amount / e.splitWith.length
        const sorted = [...unpaidExpenses].sort((a, b) => getShare(a) - getShare(b))

        let remaining = totalCustom
        const toMarkAsPaid = []
        for (const expense of sorted) {
          const share = getShare(expense)
          if (share <= remaining + 0.01) {
            toMarkAsPaid.push(expense)
            remaining -= share
          }
        }

        if (toMarkAsPaid.length > 0) {
          // Mark covered expenses as paid
          for (const expense of toMarkAsPaid) {
            await fetch(`${API_URL}/expenses/${expense._id}/payment/${paymentModal.fromId}`, {
              method: 'PATCH',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ paid: true })
            })
          }
          // Delete all custom payment records (converted to expense payments)
          for (const p of existingCustom) {
            await fetch(`${API_URL}/payments/${p._id}`, { method: 'DELETE' })
          }
          await fetch(`${API_URL}/payments/${newPayment._id}`, { method: 'DELETE' })

          // If leftover remains, create a new partial payment for it
          if (remaining > 0.01) {
            await fetch(`${API_URL}/payments`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                groupId: paymentModal.groupId,
                fromId: paymentModal.fromId,
                toId: paymentModal.toId,
                amount: remaining
              })
            })
          }
          if (onRefresh) await onRefresh()
          alert(`Payment recorded!\n${paymentModal.fromName} paid ${paymentModal.toName} ₱${parsedCustom.toFixed(2)}\n\n${toMarkAsPaid.length} expense(s) automatically marked as paid.`)
        } else {
          if (onRefresh) await onRefresh()
          alert(`Payment recorded!\n${paymentModal.fromName} paid ${paymentModal.toName} ₱${parsedCustom.toFixed(2)}`)
        }

        setCustomAmount('')
        setPaymentModal(null)
        return
      }

      // No custom amount: mark all related expense shares as fully paid
      const fromOwesToExpenses = expenses.filter(expense => {
        const paidById = typeof expense.paidBy === 'object' ? expense.paidBy._id : expense.paidBy
        if (paidById !== paymentModal.toId) return false
        return expense.splitWith.some(member => {
          const memberId = typeof member === 'object' ? member._id : member
          return memberId === paymentModal.fromId && !getPaymentStatus(expense, memberId)
        })
      })

      const toOwesFromExpenses = expenses.filter(expense => {
        const paidById = typeof expense.paidBy === 'object' ? expense.paidBy._id : expense.paidBy
        if (paidById !== paymentModal.fromId) return false
        return expense.splitWith.some(member => {
          const memberId = typeof member === 'object' ? member._id : member
          return memberId === paymentModal.toId && !getPaymentStatus(expense, memberId)
        })
      })

      const allUnpaidExpenses = [...fromOwesToExpenses, ...toOwesFromExpenses]

      if (allUnpaidExpenses.length === 0) {
        alert('No unpaid expenses found.')
        setPaymentModal(null)
        setProcessing(false)
        return
      }

      for (const expense of fromOwesToExpenses) {
        await fetch(`${API_URL}/expenses/${expense._id}/payment/${paymentModal.fromId}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ paid: true })
        })
      }

      for (const expense of toOwesFromExpenses) {
        await fetch(`${API_URL}/expenses/${expense._id}/payment/${paymentModal.toId}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ paid: true })
        })
      }

      if (onRefresh) await onRefresh()
      alert(`Payment confirmed!\n${paymentModal.fromName} paid ${paymentModal.toName} ₱${paymentModal.amount.toFixed(2)}\n\n${allUnpaidExpenses.length} expense(s) marked as paid.`)
      setCustomAmount('')
      setPaymentModal(null)
    } catch (error) {
      console.error('Error marking payment:', error)
      alert('Failed to mark payment. Please try again.')
    } finally {
      setProcessing(false)
    }
  }

  if (expenses.length === 0) {
    return (
      <div className="card">
        <div className="empty-state">
          <div className="empty-icon"><TrendingUp size={80} strokeWidth={1.5} opacity={0.4} /></div>
          <p>No expenses yet</p>
          <small>Add items to see the settlement summary!</small>
        </div>
      </div>
    )
  }

  return (
    <div className="settlement-page">
      {/* Statistics Cards at Top */}
      <div className="stats-grid">
        <div className="stat-card">
          <div className="stat-icon">
            <TrendingUp size={24} />
          </div>
          <div className="stat-content">
            <h3>Total Expenses</h3>
            <p className="stat-value">{expenses.length}</p>
            <small style={{ color: '#64748b' }}>Items tracked</small>
          </div>
        </div>

        <div className="stat-card">
          <div className="stat-icon">
            <CreditCard size={24} />
          </div>
          <div className="stat-content">
            <h3>Total Amount</h3>
            <p className="stat-value">₱{expenses.reduce((sum, exp) => sum + exp.amount, 0).toFixed(2)}</p>
            <small style={{ color: '#64748b' }}>All expenses</small>
          </div>
        </div>

        <div className="stat-card">
          <div className="stat-icon">
            <ArrowRightLeft size={24} />
          </div>
          <div className="stat-content">
            <h3>Active Members</h3>
            <p className="stat-value">{members.length}</p>
            <small style={{ color: '#64748b' }}>Participants</small>
          </div>
        </div>

        <div className="stat-card">
          <div className="stat-icon">
            <BarChart3 size={24} />
          </div>
          <div className="stat-content">
            <h3>Average per Person</h3>
            <p className="stat-value">
              ₱{members.length > 0 ? (expenses.reduce((sum, exp) => sum + exp.amount, 0) / members.length).toFixed(2) : '0.00'}
            </p>
            <small style={{ color: '#64748b' }}>Per member</small>
          </div>
        </div>
      </div>

      {/* Who Owes Whom Table */}
      <div className="card">
        <div className="card-header">
          <h2><TrendingUp size={28} style={{ display: 'inline-block', marginRight: '8px' }} /> Who Owes Whom</h2>
        </div>

        <div className="summary-section">
          <div className="table-container">
            <table className="matrix-table">
              <thead>
                <tr>
                  <th>Person</th>
                  {members.map(member => (
                    <th key={member._id}>{member.name}</th>
                  ))}
                  <th>Total Owes</th>
                  <th>Will Collect</th>
                  <th className="net-balance-header">Net Balance</th>
                </tr>
              </thead>
              <tbody>
                {members.map(fromMember => {
                  const totalOwes = Object.values(matrix[fromMember._id] || {}).reduce((sum, val) => sum + val, 0)

                  // Calculate how much this person will collect (what others owe them)
                  let willCollect = 0
                  members.forEach(otherMember => {
                    if (otherMember._id !== fromMember._id) {
                      willCollect += matrix[otherMember._id]?.[fromMember._id] || 0
                    }
                  })

                  const netBalance = willCollect - totalOwes

                  return (
                    <tr key={fromMember._id}>
                      <td className="person-name"><strong>{fromMember.name}</strong></td>
                      {members.map(toMember => {
                        const amount = matrix[fromMember._id]?.[toMember._id] || 0
                        return (
                          <td
                            key={toMember._id}
                            className={`matrix-cell ${amount > 0 ? 'has-debt' : ''}`}
                            data-label={toMember.name}
                          >
                            {amount > 0 ? `₱${amount.toFixed(0)}` : '0'}
                          </td>
                        )
                      })}
                      <td className="total-cell owes-cell" data-label="Total Owes">
                        <strong style={{ color: totalOwes > 0 ? '#ef4444' : '#64748b' }}>
                          ₱{totalOwes.toFixed(0)}
                        </strong>
                      </td>
                      <td className="total-cell collect-cell" data-label="Will Collect">
                        <strong style={{ color: willCollect > 0 ? '#10b981' : '#64748b' }}>
                          ₱{willCollect.toFixed(0)}
                        </strong>
                      </td>
                      <td className={`total-cell net-balance-cell ${netBalance >= 0 ? 'positive' : 'negative'}`} data-label="Net Balance">
                        <strong>
                          {netBalance >= 0 ? '+' : ''}₱{netBalance.toFixed(0)}
                        </strong>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* Simplified Settlement Table */}
      <div className="card">
        <div className="card-header">
          <h2><ArrowRightLeft size={28} style={{ display: 'inline-block', marginRight: '8px' }} /> Simplified Settlements</h2>
        </div>
        <div className="summary-section">
          <p className="settlement-description">Net amounts after offsetting mutual debts (who owes whom)</p>
          <div className="settlement-legend">
            <div className="legend-item">
              <span className="legend-box owes"></span>
              <span>Red cells = The person in that ROW owes money to the person in that COLUMN</span>
            </div>
            <div className="legend-item">
              <span className="legend-box receives"></span>
              <span>Green cells = The person in that ROW will RECEIVE money from the person in that COLUMN</span>
            </div>
          </div>
          <div className="table-container">
            <table className="settlement-matrix-table">
              <thead>
                <tr>
                  <th>Person</th>
                  {members.map(member => (
                    <th key={member._id}>{member.name}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {members.map(fromMember => {
                  return (
                    <tr key={fromMember._id}>
                      <td className="person-name"><strong>{fromMember.name}</strong></td>
                      {members.map(toMember => {
                        if (fromMember._id === toMember._id) {
                          return <td key={toMember._id} className="same-person">-</td>
                        }

                        const fromOwesTo = matrix[fromMember._id]?.[toMember._id] || 0
                        const toOwesFrom = matrix[toMember._id]?.[fromMember._id] || 0
                        const netAmount = fromOwesTo - toOwesFrom

                        // Show net amount only if fromMember owes toMember after offset
                        if (netAmount > 0.01) {
                          return (
                            <td key={toMember._id} className="net-debt-cell owes">
                              <div className="cell-content">
                                <span>₱{netAmount.toFixed(2)}</span>
                                <button
                                  className="pay-btn-small"
                                  onClick={() => setSelectionModal({
                                    fromId: fromMember._id,
                                    toId: toMember._id,
                                    amount: netAmount,
                                    fromName: fromMember.name,
                                    toName: toMember.name,
                                    groupId
                                  })}
                                  title="View options"
                                >
                                  <CheckCircle size={14} />
                                </button>
                              </div>
                            </td>
                          )
                        } else if (netAmount < -0.01) {
                          return (
                            <td key={toMember._id} className="net-debt-cell receives">
                              ₱{Math.abs(netAmount).toFixed(2)}
                            </td>
                          )
                        } else {
                          return (
                            <td key={toMember._id} className="net-debt-cell settled">
                              ✓
                            </td>
                          )
                        }
                      })}
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* Total Expenses by Member */}
      <div className="card">
        <div className="card-header">
          <h2><CreditCard size={28} style={{ display: 'inline-block', marginRight: '8px' }} /> Total Expenses by Member</h2>
        </div>
        <div className="balance-grid">
          {(() => {
            // Calculate total expenses paid by each member
            const memberExpenses = {}
            members.forEach(member => {
              memberExpenses[member._id] = {
                name: member.name,
                totalPaid: 0
              }
            })

            expenses.forEach(expense => {
              const paidById = typeof expense.paidBy === 'object' ? expense.paidBy._id : expense.paidBy
              if (memberExpenses[paidById]) {
                memberExpenses[paidById].totalPaid += expense.amount
              }
            })

            return Object.entries(memberExpenses)
              .sort((a, b) => b[1].totalPaid - a[1].totalPaid)
              .map(([id, data]) => (
                <div key={id} className="balance-card">
                  <div className="balance-name">{data.name}</div>
                  <div
                    className="balance-amount"
                    style={{ color: '#667eea' }}
                  >
                    ₱{data.totalPaid.toFixed(2)}
                  </div>
                  <div className="balance-status">
                    Total paid
                  </div>
                </div>
              ))
          })()}
        </div>
      </div>

      {/* Selection Modal */}
      {selectionModal && (
        <div className="modal-overlay" onClick={() => setSelectionModal(null)}>
          <div className="modal-content" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h2>Payment Options</h2>
              <button
                className="modal-close"
                onClick={() => setSelectionModal(null)}
              >
                <X size={20} />
              </button>
            </div>

            <div className="modal-body">
              <div className="payment-details">
                <div className="detail-row">
                  <span>From:</span>
                  <strong>{selectionModal.fromName}</strong>
                </div>
                <div className="detail-row">
                  <span>To:</span>
                  <strong>{selectionModal.toName}</strong>
                </div>
                <div className="detail-row">
                  <span>Amount:</span>
                  <strong style={{ color: 'var(--color-primary)', fontSize: '1.25rem' }}>
                    ₱{selectionModal.amount.toFixed(2)}
                  </strong>
                </div>
              </div>

              <p className="modal-question" style={{ marginTop: '1.5rem', marginBottom: '1rem' }}>What would you like to do?</p>
            </div>

            <div className="modal-actions" style={{ flexDirection: 'column', gap: '0.75rem' }}>
              <button
                className="btn-secondary"
                onClick={() => {
                  const transactions = getTransactionsBetween(selectionModal.fromId, selectionModal.toId)
                  setTransactionsModal({
                    ...selectionModal,
                    transactions
                  })
                  setSelectionModal(null)
                }}
                style={{ width: '100%', background: '#667eea', color: 'white', border: 'none' }}
              >
                <List size={18} />
                View Transactions
              </button>
              <button
                className="btn-primary"
                onClick={() => {
                  setPaymentModal({ ...selectionModal, groupId })
                  setSelectionModal(null)
                }}
                style={{ width: '100%' }}
              >
                <CheckCircle size={18} />
                Mark as Paid
              </button>
              <button
                className="btn-secondary"
                onClick={() => setSelectionModal(null)}
                style={{ width: '100%' }}
              >
                <X size={18} />
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Transactions Modal */}
      {transactionsModal && (
        <div className="modal-overlay" onClick={() => setTransactionsModal(null)}>
          <div className="modal-content" onClick={(e) => e.stopPropagation()} style={{ maxWidth: '900px', maxHeight: '90vh', display: 'flex', flexDirection: 'column' }}>
            <div className="modal-header">
              <h2>Transaction Details</h2>
              <button
                className="modal-close"
                onClick={() => setTransactionsModal(null)}
              >
                <X size={20} />
              </button>
            </div>

            <div className="modal-body" style={{ overflowY: 'auto', flex: 1 }}>
              <div className="payment-details" style={{ marginBottom: '1.5rem', padding: '1rem', background: 'var(--color-secondary)', borderRadius: '8px' }}>
                <div className="detail-row" style={{ flexDirection: 'column', gap: '0.5rem', alignItems: 'center' }}>
                  <span style={{ fontSize: '0.95rem', color: 'var(--color-gray-400)' }}>Net Settlement:</span>
                  <strong style={{ color: 'var(--color-primary)', fontSize: '1.3rem', textAlign: 'center' }}>
                    {transactionsModal.fromName} pays {transactionsModal.toName}: ₱{transactionsModal.amount.toFixed(2)}
                  </strong>
                </div>
              </div>

              {/* From owes To section */}
              <div style={{ marginBottom: '1.5rem' }}>
                <h3 style={{ color: '#ef4444', marginBottom: '0.75rem', fontSize: '1rem', fontWeight: '600' }}>
                  {transactionsModal.fromName} owes {transactionsModal.toName}: ₱{transactionsModal.transactions.totalOwed.toFixed(2)}
                </h3>
                {transactionsModal.transactions.fromOwesTo.length > 0 ? (
                  <div className="table-container" style={{ maxHeight: '200px', overflow: 'auto', border: '1px solid rgba(255,255,255,0.1)', borderRadius: '8px' }}>
                    <table className="expense-table" style={{ fontSize: '0.8rem' }}>
                      <thead>
                        <tr>
                          <th style={{ padding: '0.5rem' }}>Date</th>
                          <th style={{ padding: '0.5rem' }}>Item</th>
                          <th style={{ padding: '0.5rem' }}>Total</th>
                          <th style={{ padding: '0.5rem' }}>Split</th>
                          <th style={{ padding: '0.5rem' }}>Share</th>
                        </tr>
                      </thead>
                      <tbody>
                        {transactionsModal.transactions.fromOwesTo.map(expense => (
                          <tr key={expense._id}>
                            <td style={{ padding: '0.5rem' }}>{new Date(expense.date).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}</td>
                            <td style={{ padding: '0.5rem' }}>{expense.description}</td>
                            <td className="amount" style={{ padding: '0.5rem' }}>₱{expense.amount.toFixed(2)}</td>
                            <td style={{ padding: '0.5rem', textAlign: 'center' }}>{expense.splitWith.length}</td>
                            <td className="amount" style={{ padding: '0.5rem', color: '#ef4444', fontWeight: '600' }}>
                              ₱{expense.shareAmount.toFixed(2)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <p style={{ color: '#64748b', fontStyle: 'italic', padding: '0.5rem' }}>No transactions</p>
                )}
              </div>

              {/* To owes From section */}
              <div style={{ marginBottom: '1.5rem' }}>
                <h3 style={{ color: '#10b981', marginBottom: '0.75rem', fontSize: '1rem', fontWeight: '600' }}>
                  {transactionsModal.toName} owes {transactionsModal.fromName}: ₱{transactionsModal.transactions.totalReceives.toFixed(2)}
                </h3>
                {transactionsModal.transactions.toOwesFrom.length > 0 ? (
                  <div className="table-container" style={{ maxHeight: '200px', overflow: 'auto', border: '1px solid rgba(255,255,255,0.1)', borderRadius: '8px' }}>
                    <table className="expense-table" style={{ fontSize: '0.8rem' }}>
                      <thead>
                        <tr>
                          <th style={{ padding: '0.5rem' }}>Date</th>
                          <th style={{ padding: '0.5rem' }}>Item</th>
                          <th style={{ padding: '0.5rem' }}>Total</th>
                          <th style={{ padding: '0.5rem' }}>Split</th>
                          <th style={{ padding: '0.5rem' }}>Share</th>
                        </tr>
                      </thead>
                      <tbody>
                        {transactionsModal.transactions.toOwesFrom.map(expense => (
                          <tr key={expense._id}>
                            <td style={{ padding: '0.5rem' }}>{new Date(expense.date).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}</td>
                            <td style={{ padding: '0.5rem' }}>{expense.description}</td>
                            <td className="amount" style={{ padding: '0.5rem' }}>₱{expense.amount.toFixed(2)}</td>
                            <td style={{ padding: '0.5rem', textAlign: 'center' }}>{expense.splitWith.length}</td>
                            <td className="amount" style={{ padding: '0.5rem', color: '#10b981', fontWeight: '600' }}>
                              ₱{expense.shareAmount.toFixed(2)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <p style={{ color: '#64748b', fontStyle: 'italic', padding: '0.5rem' }}>No transactions</p>
                )}
              </div>

              {/* Net calculation */}
              <div style={{ borderTop: '2px solid var(--color-primary)', paddingTop: '1rem', marginTop: '1rem', background: 'var(--color-secondary)', padding: '1rem', borderRadius: '8px' }}>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem', fontSize: '0.9rem' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <span>{transactionsModal.fromName} owes:</span>
                    <strong style={{ color: '#ef4444' }}>₱{transactionsModal.transactions.totalOwed.toFixed(2)}</strong>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <span>{transactionsModal.toName} owes:</span>
                    <strong style={{ color: '#10b981' }}>-₱{transactionsModal.transactions.totalReceives.toFixed(2)}</strong>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderTop: '1px solid rgba(255,255,255,0.1)', paddingTop: '0.75rem', marginTop: '0.5rem', fontSize: '1.1rem' }}>
                    <strong>Net Amount:</strong>
                    <strong style={{ color: 'var(--color-primary)' }}>₱{(transactionsModal.transactions.totalOwed - transactionsModal.transactions.totalReceives).toFixed(2)}</strong>
                  </div>
                </div>
              </div>
            </div>

            <div className="modal-actions" style={{ borderTop: '1px solid #e2e8f0', paddingTop: '1rem' }}>
              <button
                className="btn-secondary"
                onClick={() => setTransactionsModal(null)}
              >
                <X size={18} />
                Close
              </button>
              <button
                className="btn-primary"
                onClick={() => {
                  setPaymentModal({ ...transactionsModal, groupId })
                  setTransactionsModal(null)
                }}
              >
                <CheckCircle size={18} />
                Mark as Paid
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Payment Confirmation Modal */}
      {paymentModal && (
        <div className="modal-overlay" onClick={() => !processing && setPaymentModal(null)}>
          <div className="modal-content" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h2>Confirm Payment</h2>
              <button
                className="modal-close"
                onClick={() => setPaymentModal(null)}
                disabled={processing}
              >
                <X size={20} />
              </button>
            </div>

            <div className="modal-body">
              <p className="modal-question">Mark this payment as completed?</p>

              <div className="payment-details">
                <div className="detail-row">
                  <span>From:</span>
                  <strong>{paymentModal.fromName}</strong>
                </div>
                <div className="detail-row">
                  <span>To:</span>
                  <strong>{paymentModal.toName}</strong>
                </div>
                <div className="detail-row" style={{ flexDirection: 'column', alignItems: 'flex-start', gap: '0.5rem' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', width: '100%', alignItems: 'center' }}>
                    <span>Amount:</span>
                    <strong style={{ color: 'var(--color-primary)', fontSize: '1.25rem' }}>
                      ₱{paymentModal.amount.toFixed(2)}
                    </strong>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'flex-end', width: '100%' }}>
                    <input
                      type="number"
                      min="0.01"
                      step="0.01"
                      placeholder="Custom amount"
                      value={customAmount}
                      onChange={(e) => setCustomAmount(e.target.value)}
                      style={{
                        width: '140px',
                        padding: '0.3rem 0.5rem',
                        borderRadius: '8px',
                        border: '1px solid var(--color-border, #374151)',
                        background: 'transparent',
                        color: 'var(--color-text, #f9fafb)',
                        fontSize: '0.85rem',
                        outline: 'none',
                        textAlign: 'right',
                      }}
                    />
                  </div>
                </div>
              </div>

              <div className="modal-note">
                <CheckCircle size={20} />
                <p>This will mark all related expense shares as paid and move them to the Archive.</p>
              </div>
            </div>

            <div className="modal-actions">
              <button
                className="btn-secondary"
                onClick={() => setPaymentModal(null)}
                disabled={processing}
              >
                <X size={18} />
                Cancel
              </button>
              <button
                className="btn-primary"
                onClick={handleMarkAsPaid}
                disabled={processing}
              >
                <CheckCircle size={18} />
                {processing ? 'Processing...' : 'Confirm Payment'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

export default ExpenseList
