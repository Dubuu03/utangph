import mongoose from 'mongoose'

const paymentSchema = new mongoose.Schema({
  groupId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Group',
    required: true
  },
  fromId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Member',
    required: true
  },
  toId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Member',
    required: true
  },
  amount: {
    type: Number,
    required: true,
    min: 0.01
  },
  date: {
    type: Date,
    default: Date.now
  }
}, {
  timestamps: true
})

paymentSchema.index({ groupId: 1 })
paymentSchema.index({ fromId: 1, toId: 1 })

export default mongoose.model('Payment', paymentSchema)
