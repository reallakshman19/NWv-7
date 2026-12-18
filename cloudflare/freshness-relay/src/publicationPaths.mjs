// Keep the stateless relay and browser on the same exact public allowlist.
import {isRegisteredPublicationPath} from '../../../src/utils/publicationPathRegistry.js';
export const allowedPublication=isRegisteredPublicationPath;
