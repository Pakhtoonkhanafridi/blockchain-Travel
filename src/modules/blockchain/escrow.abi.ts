export const PAYMENT_ESCROW_ABI = [
  'event PaymentReceived(bytes32 indexed bookingId, address indexed payer, address indexed airline, uint256 amount)',
  'event FundsReleased(bytes32 indexed bookingId, address indexed airline, uint256 airlineAmount, uint256 platformFee)',
  'event RefundIssued(bytes32 indexed bookingId, address indexed payer, uint256 amount, uint8 reasonCode)',
  'function release(bytes32 bookingId)',
  'function refund(bytes32 bookingId, uint8 reasonCode)',
];

export const ERC20_ABI = [
  'function balanceOf(address owner) view returns (uint256)',
  'function decimals() view returns (uint8)',
  'function symbol() view returns (string)',
];
