import express from 'express'
import Payment from '../models/Payment.js'

const router = express.Router()

// GET all payments for a group
router.get('/', async (req, res) => {
  try {
    const { groupId } = req.query
    if (!groupId) return res.status(400).json({ message: 'groupId is required' })

    const payments = await Payment.find({ groupId })
      .populate('fromId', 'name')
      .populate('toId', 'name')
      .sort({ date: -1 })
      .lean()

    res.json(payments)
  } catch (error) {
    res.status(500).json({ message: error.message })
  }
})

// POST record a custom payment
router.post('/', async (req, res) => {
  try {
    const { groupId, fromId, toId, amount } = req.body
    if (!groupId || !fromId || !toId || !amount) {
      return res.status(400).json({ message: 'groupId, fromId, toId and amount are required' })
    }

    const payment = new Payment({ groupId, fromId, toId, amount })
    await payment.save()

    const populated = await Payment.findById(payment._id)
      .populate('fromId', 'name')
      .populate('toId', 'name')

    res.status(201).json(populated)
  } catch (error) {
    res.status(400).json({ message: error.message })
  }
})

// DELETE a payment (reverse)
router.delete('/:id', async (req, res) => {
  try {
    const payment = await Payment.findByIdAndDelete(req.params.id)
    if (!payment) return res.status(404).json({ message: 'Payment not found' })
    res.json({ message: 'Payment deleted' })
  } catch (error) {
    res.status(500).json({ message: error.message })
  }
})

export default router
