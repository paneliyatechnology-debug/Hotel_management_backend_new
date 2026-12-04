/**
 * HTTP interface for Guest Communication Center.
 */
const guestCommunicationService = require('../services/guestCommunicationService');
const { success } = require('../utils/response');
const { HTTP_STATUS, MESSAGES } = require('../constants');

const listCommunications = async (req, res, next) => {
  try {
    const data = await guestCommunicationService.listCommunications(req.query, req.user);
    return success(res, MESSAGES.GUEST_COMMUNICATIONS_RETRIEVED_SUCCESS, data);
  } catch (err) {
    next(err);
  }
};

const listRecipients = async (req, res, next) => {
  try {
    const data = await guestCommunicationService.listRecipients(req.user);
    return success(res, MESSAGES.GUEST_COMMUNICATION_RECIPIENTS_RETRIEVED_SUCCESS, data);
  } catch (err) {
    next(err);
  }
};

const sendCommunication = async (req, res, next) => {
  try {
    const data = await guestCommunicationService.sendCommunication(req.body, req.user);
    const ok = data?.status === 'SENT';
    return success(
      res,
      ok ? MESSAGES.GUEST_COMMUNICATION_SENT_SUCCESS : MESSAGES.GUEST_COMMUNICATION_FAILED,
      data,
      ok ? HTTP_STATUS.CREATED : HTTP_STATUS.OK
    );
  } catch (err) {
    next(err);
  }
};

module.exports = {
  listCommunications,
  listRecipients,
  sendCommunication,
};
