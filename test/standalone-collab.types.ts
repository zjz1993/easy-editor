// Compile against emitted declarations, independently of the Vite source aliases.
import type {CollabOptions, CollabInstance, TextoryCollabAPI} from '../packages/standalone/dist/index';

declare const options: CollabOptions;
const api: TextoryCollabAPI = window.TextoryCollab!;
const doc = new api.Y.Doc();
const instance: CollabInstance = api.create(document.body, {...options, doc, seedTitle: 'Title'})!;
instance.setOptions({editable: false, presence: true});
instance.getJSON();
// @ts-expect-error The host owns the document.
instance.clear();
// @ts-expect-error Whole-document replacement is unavailable.
instance.setHTML('');
// @ts-expect-error Whole-document replacement is unavailable.
instance.setJSON({});
// @ts-expect-error Session identity is fixed.
instance.setOptions({doc});
// @ts-expect-error Ordinary editor content must never overwrite a shared document.
api.create(document.body, {...options, content: ''});
// @ts-expect-error Initial titles use seedTitle.
api.create(document.body, {...options, title: ''});
